import type { Campaign } from '@/types'
import type {
  DiscoveryPrecisionMode,
  DiscoveryQuery,
  DiscoveryRejectionRecord,
  DiscoveryResult,
  ProviderSearchState,
  TargetingPreview,
} from '@/types/discovery'
import { seedData } from '@/data/seed'
import { AppError } from '@/lib/errors'
import {
  delay,
  requireAuthContext,
  requirePermission,
  requireTenantBusiness,
} from '@/services/session/context'
import { creditCheckService } from '@/services/credits/creditCheckService'
import { creditService } from '@/services/credits/creditService'
import { getCreditCost } from '@/config/billing'
import { clampDiscoveryLimit, leadProviderConfig } from '@/config/leadProvider'
import { discoveryRuntimeConfig } from '@/config/discovery'
import { smartQueryBuilder } from './smartQueryBuilder'
import { discoveryProviderRegistry } from './discoveryProviderRegistry'
import { providerSelectionService } from './providerSelectionService'
import { discoveryFilterService } from './discoveryFilterService'
import { leadNormalizationService } from '@/services/leads/leadNormalizationService'
import { leadDeduplicationService } from '@/services/leads/leadDeduplicationService'
import { leadSourceService } from './leadSourceService'
import { leadDiscoveryRateLimiter } from '@/services/leads/leadDiscoveryRateLimiter'
import { discoveryStrategyService } from '@/services/scheduler/discoveryStrategyService'

function ensureDiscoveryArrays() {
  if (!seedData.discoveryRejections) seedData.discoveryRejections = []
  if (!seedData.providerSearchStates) seedData.providerSearchStates = []
  if (!seedData.providerHealthEvents) seedData.providerHealthEvents = []
}

function recordHealth(provider: string, ok: boolean, latencyMs: number, rateLimited = false) {
  ensureDiscoveryArrays()
  seedData.providerHealthEvents.unshift({
    id: `phe_${crypto.randomUUID()}`,
    provider,
    ok,
    latencyMs,
    rateLimited,
    at: new Date().toISOString(),
  })
}

function getOrCreateSearchState(input: {
  campaignId: string
  tenantId: string
  provider: string
  queryHash: string
}): ProviderSearchState {
  ensureDiscoveryArrays()
  let row = seedData.providerSearchStates.find(
    (s) =>
      s.campaignId === input.campaignId &&
      s.provider === input.provider &&
      s.queryHash === input.queryHash,
  )
  if (!row) {
    const now = new Date().toISOString()
    row = {
      id: `pss_${crypto.randomUUID()}`,
      campaignId: input.campaignId,
      tenantId: input.tenantId,
      provider: input.provider,
      queryHash: input.queryHash,
      cursor: null,
      lastSuccessfulRunAt: null,
      createdAt: now,
      updatedAt: now,
    }
    seedData.providerSearchStates.unshift(row)
  }
  return row
}

function reject(
  input: {
    tenantId: string
    campaignId: string
    jobId: string | null
    provider: string
    reason: DiscoveryRejectionRecord['reason']
    businessName: string | null
    externalId: string | null
  },
) {
  ensureDiscoveryArrays()
  seedData.discoveryRejections.unshift({
    id: `drej_${crypto.randomUUID()}`,
    ...input,
    createdAt: new Date().toISOString(),
  })
}

/**
 * Provider-agnostic discovery engine facade.
 * Orchestrates query build → source selection → discover → filter → normalize → dedupe → attribute.
 */
export const leadDiscoveryEngine = {
  buildQuery: smartQueryBuilder.buildFromCampaign.bind(smartQueryBuilder),
  previewTargeting(campaign: Campaign): TargetingPreview {
    return smartQueryBuilder.preview(campaign)
  },

  selectSources(query: DiscoveryQuery) {
    return providerSelectionService.selectProviders({ query })
  },

  async discover(input: {
    campaignId: string
    precision?: DiscoveryPrecisionMode
    limit?: number
    preview?: boolean
    providers?: string[]
  }): Promise<{
    query: DiscoveryQuery
    providers: string[]
    results: DiscoveryResult[]
    accepted: DiscoveryResult[]
    rejected: number
    duplicates: number
    newCount: number
    nextCursors: Record<string, string | null>
  }> {
    await delay(20)
    ensureDiscoveryArrays()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'lead.discover')

    const campaign = seedData.campaigns.find((c) => c.id === input.campaignId)
    if (!campaign || campaign.tenantId !== ctx.tenant.id) {
      throw new AppError('Campaign not found', { code: 'not_found', status: 404 })
    }
    requireTenantBusiness(ctx, campaign.businessId)

    if (!input.preview) {
      const credits = await creditCheckService.canDiscover(ctx.tenant.id)
      if (!credits.allowed) {
        throw new AppError(credits.reason ?? 'Insufficient lead credits.', {
          code: 'insufficient_credits',
          status: 402,
        })
      }
    }

    const runIndex = discoveryStrategyService.runIndexForCampaign(
      campaign.id,
      campaign.timezone || 'Asia/Kolkata',
    )
    const plan = discoveryStrategyService.buildQueryPlan(campaign, runIndex)
    const query = smartQueryBuilder.buildFromCampaign(campaign, {
      precision: input.precision ?? 'balanced',
      keywordOverrides: plan.keywords,
      locationOverrides: plan.locations,
    })

    const selection = this.selectSources(query)
    const providerNames =
      input.providers?.filter((p) => discoveryProviderRegistry.isAvailable(p)) ??
      [selection.primary, selection.secondary].filter(Boolean) as string[]

    const dailyCap = campaign.dailyLeadLimit ?? leadProviderConfig.standardDiscoveryLimit
    const limit = Math.min(
      clampDiscoveryLimit(input.limit, Boolean(input.preview)),
      dailyCap,
      leadProviderConfig.maxProviderRecords,
    )
    // Do not fetch thousands when only a small number is required
    const fetchLimit = Math.min(
      limit * discoveryRuntimeConfig.maxDiscoveryFetchMultiplier,
      leadProviderConfig.maxProviderRecords,
    )

    const reservationId = `res_disc_${crypto.randomUUID()}`
    if (!input.preview) {
      await creditService.reserve({
        tenantId: ctx.tenant.id,
        amount: getCreditCost('lead_discovery'),
        reservationId,
        referenceType: 'discovery',
        referenceId: campaign.id,
        description: 'Lead discovery',
      })
    }

    const allResults: DiscoveryResult[] = []
    const nextCursors: Record<string, string | null> = {}
    let rejected = 0

    try {
      for (const providerName of providerNames) {
        const provider = discoveryProviderRegistry.get(providerName)
        if (!provider) continue
        const rate = provider.getRateLimit()
        if (rate.remaining <= 0) {
          reject({
            tenantId: ctx.tenant.id,
            campaignId: campaign.id,
            jobId: null,
            provider: providerName,
            reason: 'PROVIDER_ERROR',
            businessName: null,
            externalId: null,
          })
          rejected += 1
          recordHealth(providerName, false, 0, true)
          continue
        }

        const state = getOrCreateSearchState({
          campaignId: campaign.id,
          tenantId: ctx.tenant.id,
          provider: providerName,
          queryHash: query.queryHash,
        })

        const started = Date.now()
        let attempt = 0
        let lastError: unknown
        while (attempt <= discoveryRuntimeConfig.maxRetries) {
          try {
            const page = await provider.search(query, {
              limit: fetchLimit,
              cursor: state.cursor,
            })
            recordHealth(providerName, true, Date.now() - started)
            nextCursors[providerName] = page.nextCursor
            state.cursor = page.nextCursor
            state.lastSuccessfulRunAt = new Date().toISOString()
            state.updatedAt = state.lastSuccessfulRunAt
            for (const r of page.results) {
              // Prefer new records via search memory
              if (
                r.externalId &&
                leadSourceService.hasSeenIdentity({
                  campaignId: campaign.id,
                  provider: providerName,
                  externalId: r.externalId,
                })
              ) {
                // still allow through for attribution refresh, marked later as duplicate
              }
              const filter = discoveryFilterService.evaluate(r, query)
              if (!filter.accepted) {
                rejected += 1
                reject({
                  tenantId: ctx.tenant.id,
                  campaignId: campaign.id,
                  jobId: null,
                  provider: providerName,
                  reason: filter.reason ?? 'LOW_MATCH',
                  businessName: r.businessName,
                  externalId: r.externalId,
                })
                continue
              }
              allResults.push({ ...r, discoveryMatchScore: filter.matchScore })
            }
            lastError = null
            break
          } catch (error) {
            lastError = error
            const code =
              error instanceof AppError
                ? error.code
                : error instanceof Error
                  ? error.message
                  : ''
            const retryable = discoveryRuntimeConfig.retryableCodes.some((c) =>
              String(code).includes(c),
            )
            if (!retryable) break
            attempt += 1
          }
        }
        if (lastError) {
          recordHealth(providerName, false, Date.now() - started)
          reject({
            tenantId: ctx.tenant.id,
            campaignId: campaign.id,
            jobId: null,
            provider: providerName,
            reason: 'PROVIDER_ERROR',
            businessName: null,
            externalId: null,
          })
          rejected += 1
        }
      }

      // Normalize + dedupe across providers
      const existing = seedData.leads.filter(
        (l) => l.tenantId === ctx.tenant.id && l.businessId === campaign.businessId,
      )
      const accepted: DiscoveryResult[] = []
      let duplicates = 0
      let newCount = 0

      for (const result of allResults) {
        let raw = discoveryProviderRegistry.toRawLeadRecord(result)
        raw = leadNormalizationService.normalizeRaw(raw)
        if (!leadNormalizationService.isBasicallyValid(raw)) {
          rejected += 1
          reject({
            tenantId: ctx.tenant.id,
            campaignId: campaign.id,
            jobId: null,
            provider: result.provider,
            reason: 'INVALID_DATA',
            businessName: result.businessName,
            externalId: result.externalId,
          })
          continue
        }
        const match = leadDeduplicationService.findMatch(raw, existing)
        if (match && (match.matchType === 'exact' || match.matchType === 'probable')) {
          duplicates += 1
          const lead = existing.find((l) => l.id === match.existingLeadId)
          if (lead) {
            await leadSourceService.attachSource({
              leadId: lead.id,
              businessId: campaign.businessId,
              result,
            })
            const merged = leadSourceService.mergeFieldsPreferStronger(lead, raw)
            lead.phone = merged.phone
            lead.email = merged.email
            lead.website = merged.website
            lead.address = merged.address
            leadSourceService.recordHistory({
              leadId: lead.id,
              campaignId: campaign.id,
              tenantId: ctx.tenant.id,
              provider: result.provider,
              externalId: result.externalId,
              queryHash: query.queryHash,
            })
          }
          continue
        }

        if (accepted.length >= limit) continue
        accepted.push(result)
        newCount += 1

        if (!input.preview) {
          const createdAt = new Date().toISOString()
          const leadId = `lead_${crypto.randomUUID()}`
          seedData.leads.unshift({
            id: leadId,
            tenantId: ctx.tenant.id,
            businessId: campaign.businessId,
            campaignId: campaign.id,
            companyName: raw.businessName,
            businessName: raw.businessName,
            contactName: result.contactName,
            description: raw.description,
            email: raw.email,
            phone: raw.phone,
            website: raw.website,
            industry: raw.industry,
            businessType: raw.businessType,
            address: raw.address,
            city: raw.city,
            state: raw.state,
            country: raw.country,
            postalCode: null,
            latitude: null,
            longitude: null,
            status: 'discovered',
            verificationStatus: 'pending',
            sourceRef: raw.externalId,
            sourceProvider: result.provider,
            sourceRecordId: raw.externalId,
            sourceUrl: raw.sourceUrl,
            relevanceScore: result.discoveryMatchScore,
            intentScore: null,
            qualityScore: null,
            qualityClassification: null,
            qualificationStatus: null,
            isSaved: false,
            followUpAt: null,
            deliveredAt: null,
            deliveryStatus: 'pending',
            isMock: result.isMock,
            discoveryJobId: null,
            createdAt,
            updatedAt: createdAt,
          } as unknown as (typeof seedData.leads)[number])
          existing.unshift(seedData.leads[0]!)
          await leadSourceService.attachSource({
            leadId,
            businessId: campaign.businessId,
            result,
          })
          leadSourceService.recordHistory({
            leadId,
            campaignId: campaign.id,
            tenantId: ctx.tenant.id,
            provider: result.provider,
            externalId: result.externalId,
            queryHash: query.queryHash,
          })
          if (!seedData.leadSourceRecords) seedData.leadSourceRecords = []
          seedData.leadSourceRecords.unshift({
            id: `lsr_${crypto.randomUUID()}`,
            leadId,
            tenantId: ctx.tenant.id,
            provider: result.provider,
            externalId: result.externalId,
            sourceUrl: result.sourceUrl,
            rawMetadata: result.rawMetadata,
            fetchedAt: createdAt,
          })
        }
      }

      if (!input.preview) {
        await creditService.consume({
          reservationId,
          description: 'Lead discovery consumption',
          referenceType: 'discovery',
          referenceId: campaign.id,
        })
      }

      return {
        query,
        providers: providerNames,
        results: allResults,
        accepted,
        rejected,
        duplicates,
        newCount: input.preview ? accepted.length : newCount,
        nextCursors,
      }
    } catch (error) {
      if (!input.preview) {
        await creditService.release(reservationId).catch(() => undefined)
      }
      throw error
    }
  },

  async discoverBatch(campaignIds: string[], options?: { preview?: boolean; limit?: number }) {
    const out = []
    for (const campaignId of campaignIds) {
      out.push(await this.discover({ campaignId, ...options }))
    }
    return out
  },
}

// silence unused import if tree-shaken oddly
void leadDiscoveryRateLimiter
