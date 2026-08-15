import type {
  DiscoverySummary,
  Lead,
  LeadDiscoveryJob,
  LeadDiscoveryRequest,
  LeadDuplicate,
  LeadListFilters,
  LeadSourceRecord,
  RawLeadRecord,
} from '@/types'
import { AUDIT_ACTIONS } from '@/types'
import { seedData } from '@/data/seed'
import { AppError } from '@/lib/errors'
import {
  delay,
  requireAuthContext,
  requirePermission,
  requireTenantBusiness,
  requireActiveTenantOperational,
} from '@/services/session/context'
import { clampDiscoveryLimit, leadProviderConfig } from '@/config/leadProvider'
import { leadNormalizationService } from './leadNormalizationService'
import { leadDeduplicationService } from './leadDeduplicationService'
import { leadDiscoveryRateLimiter } from './leadDiscoveryRateLimiter'
import { creditCheckService } from '@/services/credits/creditCheckService'
import { getLeadDataProvider } from './providerFactory'
import { isSameTimezoneDay } from '@/lib/timezone'
import { permissionService } from '@/services/permissions/permissionService'

function requireCampaignForDiscovery(
  ctx: { tenant: { id: string } },
  campaignId: string,
  options?: { allowNonActive?: boolean },
) {
  const campaign = seedData.campaigns.find((c) => c.id === campaignId)
  if (!campaign || campaign.tenantId !== ctx.tenant.id) {
    throw new AppError('Campaign not found', { code: 'not_found', status: 404 })
  }
  if (!options?.allowNonActive && campaign.status !== 'active') {
    throw new AppError(
      campaign.status === 'draft'
        ? 'Draft campaigns cannot run discovery. Activate the campaign first.'
        : campaign.status === 'paused'
          ? 'Paused campaigns cannot run discovery. Resume the campaign first.'
          : 'Archived campaigns cannot run discovery.',
      { code: 'campaign_not_active', status: 400 },
    )
  }
  return campaign
}

function buildRequestKey(campaignId: string, targetingVersionId: string | null, preview: boolean) {
  return `${campaignId}:${targetingVersionId ?? 'none'}:${preview ? 'preview' : 'persist'}`
}

function ensureSeedArrays() {
  if (!seedData.leadSourceRecords) seedData.leadSourceRecords = []
  if (!seedData.leadDuplicates) seedData.leadDuplicates = []
  if (!seedData.leadDiscoveryJobs) seedData.leadDiscoveryJobs = []
  if (!seedData.verificationQueue) seedData.verificationQueue = []
}

function toLeadFromRaw(input: {
  raw: RawLeadRecord
  tenantId: string
  businessId: string
  campaignId: string
  jobId: string | null
}): Lead {
  const now = new Date().toISOString()
  const name = input.raw.businessName
  return {
    id: `lead_${crypto.randomUUID()}`,
    tenantId: input.tenantId,
    businessId: input.businessId,
    campaignId: input.campaignId,
    businessName: name,
    companyName: name,
    contactName: null,
    description: input.raw.description,
    email: input.raw.email,
    phone: input.raw.phone,
    website: input.raw.website,
    industry: input.raw.industry,
    businessType: input.raw.businessType,
    city: input.raw.city,
    state: input.raw.state,
    country: input.raw.country,
    address: input.raw.address,
    postalCode: input.raw.postalCode,
    latitude: input.raw.latitude,
    longitude: input.raw.longitude,
    sourceProvider: input.raw.source,
    sourceRecordId: input.raw.externalId,
    sourceUrl: input.raw.sourceUrl,
    sourceRef: input.raw.externalId,
    status: 'discovered',
    verificationStatus: 'pending',
    qualityScore: null,
    relevanceScore: null,
    intentScore: null,
    qualificationStatus: null,
    qualityClassification: null,
    deliveryStatus: 'pending',
    deliveredAt: null,
    isSaved: false,
    followUpAt: null,
    isMock: input.raw.isMock || input.raw.source === 'MOCK_PROVIDER',
    discoveryJobId: input.jobId,
    createdAt: now,
    updatedAt: now,
  }
}

async function executeDiscoveryPipeline(input: {
  job: LeadDiscoveryJob
  request: LeadDiscoveryRequest
  persist: boolean
}): Promise<DiscoverySummary> {
  ensureSeedArrays()
  const provider = getLeadDataProvider()
  const started = Date.now()

  input.job.status = 'running'
  input.job.startedAt = new Date().toISOString()
  input.job.updatedAt = input.job.startedAt

  try {
    const response = provider.discover
      ? await provider.discover(input.request)
      : await provider.searchBusinesses({
          query: input.request.keywords[0] ?? input.request.industries[0] ?? '',
          locations: input.request.locations,
          industries: input.request.industries,
          businessTypes: input.request.businessTypes,
          leadTypes: input.request.leadTypes,
          keywords: input.request.keywords,
          excludedKeywords: input.request.excludedKeywords,
          limit: input.request.limit,
          cursor: input.request.cursor,
        })

    if (Date.now() - started > leadProviderConfig.timeoutMs) {
      throw new AppError('Discovery provider timed out.', {
        code: 'provider_timeout',
        status: 504,
      })
    }

    input.job.totalFetched = response.records.length
    let normalizedCount = 0
    let duplicateCount = 0
    let newCount = 0

    const tenantLeads = seedData.leads.filter(
      (l) =>
        l.tenantId === input.request.tenantId &&
        l.businessId === input.request.businessId &&
        l.campaignId === input.request.campaignId,
    )

    for (const raw of response.records) {
      const normalized = leadNormalizationService.normalizeRaw(
        await provider.normalizeRawRecord(raw),
      )
      if (!leadNormalizationService.isBasicallyValid(normalized)) continue
      normalizedCount += 1

      const match = leadDeduplicationService.findMatch(normalized, tenantLeads)
      if (match && (match.matchType === 'exact' || match.matchType === 'probable')) {
        duplicateCount += 1
        if (input.persist) {
          const dup: LeadDuplicate = {
            id: `ldup_${crypto.randomUUID()}`,
            tenantId: input.request.tenantId,
            leadId: match.existingLeadId,
            duplicateLeadId: match.existingLeadId,
            matchType: match.matchType,
            confidence: match.confidence,
            status: 'pending',
            signals: match.signals,
            createdAt: new Date().toISOString(),
          }
          // Track against existing lead only — do not create a second lead for exact/probable
          seedData.leadDuplicates.unshift(dup)
        }
        continue
      }

      if (match?.matchType === 'possible' && input.persist) {
        // Possible match: still create lead, but record relationship for review
      }

      if (!input.persist) {
        newCount += 1
        continue
      }

      const lead = toLeadFromRaw({
        raw: normalized,
        tenantId: input.request.tenantId,
        businessId: input.request.businessId,
        campaignId: input.request.campaignId,
        jobId: input.job.id,
      })
      seedData.leads.unshift(lead)
      tenantLeads.unshift(lead)
      newCount += 1

      const source: LeadSourceRecord = {
        id: `lsr_${crypto.randomUUID()}`,
        leadId: lead.id,
        tenantId: lead.tenantId,
        provider: normalized.source,
        externalId: normalized.externalId,
        sourceUrl: normalized.sourceUrl,
        rawMetadata: normalized.rawMetadata,
        fetchedAt: new Date().toISOString(),
      }
      seedData.leadSourceRecords.unshift(source)

      seedData.verificationQueue.unshift({
        id: `vq_${crypto.randomUUID()}`,
        leadId: lead.id,
        tenantId: lead.tenantId,
        status: 'pending',
        createdAt: new Date().toISOString(),
      })

      if (match?.matchType === 'possible') {
        seedData.leadDuplicates.unshift({
          id: `ldup_${crypto.randomUUID()}`,
          tenantId: input.request.tenantId,
          leadId: lead.id,
          duplicateLeadId: match.existingLeadId,
          matchType: 'possible',
          confidence: match.confidence,
          status: 'pending',
          signals: match.signals,
          createdAt: new Date().toISOString(),
        })
      }
    }

    input.job.totalNormalized = normalizedCount
    input.job.totalDuplicates = duplicateCount
    input.job.totalNewLeads = newCount
    input.job.status =
      response.records.length === 0
        ? 'completed'
        : newCount === 0 && duplicateCount > 0
          ? 'completed'
          : response.hasMore
            ? 'partial'
            : 'completed'
    input.job.completedAt = new Date().toISOString()
    input.job.updatedAt = input.job.completedAt
    input.job.errorMessage =
      response.records.length === 0
        ? 'No matching records were found for this targeting.'
        : null

    return {
      jobId: input.job.id,
      recordsFound: response.totalFound,
      normalized: normalizedCount,
      duplicates: duplicateCount,
      newLeads: newCount,
      verification: 'pending',
      provider: response.provider,
      preview: !input.persist,
      message:
        response.records.length === 0
          ? 'No matching records were found for this targeting.'
          : input.persist
            ? 'Newly discovered leads are queued for verification.'
            : 'This is a provider discovery result, not a verification guarantee.',
    }
  } catch (error) {
    input.job.status = 'failed'
    input.job.completedAt = new Date().toISOString()
    input.job.updatedAt = input.job.completedAt
    input.job.errorMessage =
      error instanceof AppError ? error.message : 'Discovery failed unexpectedly.'
    throw error
  }
}

export const leadDiscoveryJobService = {
  async createJob(input: {
    campaignId: string
    preview?: boolean
    limit?: number
  }): Promise<LeadDiscoveryJob> {
    await delay(40)
    ensureSeedArrays()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'lead.discover')
    requireActiveTenantOperational(ctx)
    const campaign = requireCampaignForDiscovery(ctx, input.campaignId, {
      allowNonActive: Boolean(input.preview),
    })
    requireTenantBusiness(ctx, campaign.businessId, { allowArchived: false })

    if (!input.preview) {
      const credits = await creditCheckService.canDiscover(ctx.tenant.id)
      if (!credits.allowed) {
        throw new AppError(credits.reason ?? 'Insufficient lead credits.', {
          code: 'insufficient_credits',
          status: 402,
        })
      }
    }

    const targetingVersionId = campaign.currentTargetingVersionId
    const requestKey = buildRequestKey(campaign.id, targetingVersionId, Boolean(input.preview))
    const lockKey = `discover:${campaign.id}`

    const existingOpen = seedData.leadDiscoveryJobs.find(
      (j) =>
        j.campaignId === campaign.id &&
        j.tenantId === ctx.tenant.id &&
        (j.status === 'queued' || j.status === 'running') &&
        j.preview === Boolean(input.preview),
    )
    if (existingOpen) {
      throw new AppError('A discovery job is already in progress for this campaign.', {
        code: 'discovery_in_progress',
        status: 409,
      })
    }

    if (!leadDiscoveryRateLimiter.tryAcquire(lockKey)) {
      throw new AppError('Discovery is already running. Please wait.', {
        code: 'rate_limited',
        status: 429,
      })
    }

    // Idempotency: reuse completed identical request within window for non-preview
    if (!input.preview && leadDiscoveryRateLimiter.findRecentRequest(requestKey)) {
      const recent = seedData.leadDiscoveryJobs.find(
        (j) => j.requestKey === requestKey && j.status === 'completed',
      )
      if (recent) {
        leadDiscoveryRateLimiter.release(lockKey)
        return recent
      }
    }

    const now = new Date().toISOString()
    const job: LeadDiscoveryJob = {
      id: `ldj_${crypto.randomUUID()}`,
      tenantId: ctx.tenant.id,
      businessId: campaign.businessId,
      campaignId: campaign.id,
      targetingVersionId,
      provider: leadProviderConfig.provider === 'mock' ? 'MOCK_PROVIDER' : 'EXTERNAL_PROVIDER',
      status: 'queued',
      requestKey,
      preview: Boolean(input.preview),
      requestedBy: ctx.user.id,
      startedAt: null,
      completedAt: null,
      totalFetched: 0,
      totalNormalized: 0,
      totalDuplicates: 0,
      totalNewLeads: 0,
      errorMessage: null,
      createdAt: now,
      updatedAt: now,
    }
    seedData.leadDiscoveryJobs.unshift(job)

    seedData.auditLogs.unshift({
      id: `audit_${crypto.randomUUID()}`,
      userId: ctx.user.id,
      tenantId: ctx.tenant.id,
      businessId: campaign.businessId,
      action: AUDIT_ACTIONS.LEAD_DISCOVERY_STARTED,
      entityType: 'lead_discovery_job',
      entityId: job.id,
      metadata: { campaignId: campaign.id, preview: job.preview },
      timestamp: now,
      ipAddress: null,
    })

    try {
      await this.runJob(job.id, input.limit)
    } finally {
      leadDiscoveryRateLimiter.release(lockKey)
      leadDiscoveryRateLimiter.markRequest(requestKey)
    }

    return seedData.leadDiscoveryJobs.find((j) => j.id === job.id) ?? job
  },

  async getJob(jobId: string): Promise<LeadDiscoveryJob> {
    await delay(20)
    const ctx = requireAuthContext()
    requirePermission(ctx, 'lead.view')
    ensureSeedArrays()
    const job = seedData.leadDiscoveryJobs.find((j) => j.id === jobId)
    if (!job || job.tenantId !== ctx.tenant.id) {
      throw new AppError('Discovery job not found', { code: 'not_found', status: 404 })
    }
    return job
  },

  async listJobs(campaignId?: string): Promise<LeadDiscoveryJob[]> {
    await delay(20)
    const ctx = requireAuthContext()
    requirePermission(ctx, 'lead.view')
    ensureSeedArrays()
    return seedData.leadDiscoveryJobs.filter(
      (j) =>
        j.tenantId === ctx.tenant.id && (!campaignId || j.campaignId === campaignId),
    )
  },

  async cancelJob(jobId: string): Promise<LeadDiscoveryJob> {
    await delay(20)
    const ctx = requireAuthContext()
    requirePermission(ctx, 'lead.discover')
    ensureSeedArrays()
    const job = seedData.leadDiscoveryJobs.find((j) => j.id === jobId)
    if (!job || job.tenantId !== ctx.tenant.id) {
      throw new AppError('Discovery job not found', { code: 'not_found', status: 404 })
    }
    if (job.status === 'completed' || job.status === 'failed' || job.status === 'cancelled') {
      return job
    }
    job.status = 'cancelled'
    job.completedAt = new Date().toISOString()
    job.updatedAt = job.completedAt
    return job
  },

  async runJob(jobId: string, limit?: number): Promise<DiscoverySummary> {
    const ctx = requireAuthContext()
    ensureSeedArrays()
    const job = seedData.leadDiscoveryJobs.find((j) => j.id === jobId)
    if (!job || job.tenantId !== ctx.tenant.id) {
      throw new AppError('Discovery job not found', { code: 'not_found', status: 404 })
    }
    if (job.status === 'cancelled') {
      throw new AppError('Discovery job was cancelled', {
        code: 'validation_failed',
        status: 400,
      })
    }

    const campaign = requireCampaignForDiscovery(ctx, job.campaignId, {
      allowNonActive: job.preview,
    })
    const targeting = campaign.targeting
    const request: LeadDiscoveryRequest = {
      campaignId: campaign.id,
      tenantId: ctx.tenant.id,
      businessId: campaign.businessId,
      targetingVersionId: job.targetingVersionId,
      locations: targeting.locations,
      industries: targeting.targetIndustries,
      businessTypes: targeting.targetBusinessTypes,
      leadTypes: targeting.targetLeadTypes,
      keywords: targeting.includeKeywords,
      excludedKeywords: targeting.excludeKeywords,
      limit: clampDiscoveryLimit(limit, job.preview),
      cursor: null,
      page: null,
      provider: job.provider,
      preview: job.preview,
      requestKey: job.requestKey,
    }

    const summary = await executeDiscoveryPipeline({
      job,
      request,
      persist: !job.preview,
    })

    seedData.auditLogs.unshift({
      id: `audit_${crypto.randomUUID()}`,
      userId: ctx.user.id,
      tenantId: ctx.tenant.id,
      businessId: campaign.businessId,
      action: AUDIT_ACTIONS.LEAD_DISCOVERY_COMPLETED,
      entityType: 'lead_discovery_job',
      entityId: job.id,
      metadata: { ...summary },
      timestamp: new Date().toISOString(),
      ipAddress: null,
    })

    return summary
  },

  async retryJob(jobId: string): Promise<LeadDiscoveryJob> {
    await delay(20)
    const ctx = requireAuthContext()
    requirePermission(ctx, 'lead.discover')
    ensureSeedArrays()
    const previous = seedData.leadDiscoveryJobs.find((j) => j.id === jobId)
    if (!previous || previous.tenantId !== ctx.tenant.id) {
      throw new AppError('Discovery job not found', { code: 'not_found', status: 404 })
    }
    return this.createJob({
      campaignId: previous.campaignId,
      preview: previous.preview,
    })
  },
}

export const leadDiscoveryService = {
  async discoverCampaignLeads(campaignId: string): Promise<DiscoverySummary> {
    const job = await leadDiscoveryJobService.createJob({ campaignId, preview: false })
    return {
      jobId: job.id,
      recordsFound: job.totalFetched,
      normalized: job.totalNormalized,
      duplicates: job.totalDuplicates,
      newLeads: job.totalNewLeads,
      verification: 'pending',
      provider: job.provider,
      preview: false,
      message:
        job.errorMessage ??
        (job.totalNewLeads === 0 && job.totalFetched === 0
          ? 'No matching records were found for this targeting.'
          : 'Newly discovered leads are queued for verification.'),
    }
  },

  async discoverByCampaign(campaignId: string): Promise<DiscoverySummary> {
    return this.discoverCampaignLeads(campaignId)
  },

  async discoverByTargeting(campaignId: string): Promise<DiscoverySummary> {
    return this.discoverCampaignLeads(campaignId)
  },

  async previewDiscovery(campaignId: string): Promise<DiscoverySummary & { records: RawLeadRecord[] }> {
    const job = await leadDiscoveryJobService.createJob({
      campaignId,
      preview: true,
    })
    // Preview does not persist — re-fetch provider results for UI display
    const ctx = requireAuthContext()
    const campaign = requireCampaignForDiscovery(ctx, campaignId, { allowNonActive: true })
    const provider = getLeadDataProvider()
    const response = await provider.searchBusinesses({
      query: campaign.targeting.includeKeywords[0] ?? campaign.targeting.targetLeadTypes[0] ?? '',
      locations: campaign.targeting.locations,
      industries: campaign.targeting.targetIndustries,
      businessTypes: campaign.targeting.targetBusinessTypes,
      leadTypes: campaign.targeting.targetLeadTypes,
      keywords: campaign.targeting.includeKeywords,
      excludedKeywords: campaign.targeting.excludeKeywords,
      limit: clampDiscoveryLimit(undefined, true),
    })
    return {
      jobId: job.id,
      recordsFound: response.totalFound,
      normalized: job.totalNormalized,
      duplicates: job.totalDuplicates,
      newLeads: job.totalNewLeads,
      verification: 'pending',
      provider: response.provider,
      preview: true,
      message: 'This is a provider discovery result, not a verification guarantee.',
      records: response.records,
    }
  },
}

export const leadService = {
  async listLeads(filters: LeadListFilters = {}): Promise<Lead[]> {
    await delay(40)
    const ctx = requireAuthContext()
    requirePermission(ctx, 'lead.view')
    let rows = seedData.leads.filter((l) => l.tenantId === ctx.tenant.id)

    // Never expose leads for businesses the user cannot access
    rows = rows.filter((l) => permissionService.canAccessBusiness(l.businessId))

    if (filters.businessId) {
      requireTenantBusiness(ctx, filters.businessId, { allowArchived: true })
      if (!permissionService.canAccessBusiness(filters.businessId)) {
        throw new AppError('Business not found', { code: 'not_found', status: 404 })
      }
      rows = rows.filter((l) => l.businessId === filters.businessId)
    }
    if (filters.campaignId) {
      const campaign = seedData.campaigns.find((c) => c.id === filters.campaignId)
      if (!campaign || campaign.tenantId !== ctx.tenant.id) {
        throw new AppError('Campaign not found', { code: 'not_found', status: 404 })
      }
      rows = rows.filter((l) => l.campaignId === filters.campaignId)
    }
    if (filters.industry) {
      rows = rows.filter((l) =>
        (l.industry ?? '').toLowerCase().includes(filters.industry!.toLowerCase()),
      )
    }
    if (filters.businessType) {
      rows = rows.filter((l) =>
        (l.businessType ?? '').toLowerCase().includes(filters.businessType!.toLowerCase()),
      )
    }
    if (filters.location) {
      const q = filters.location.toLowerCase()
      rows = rows.filter((l) =>
        [l.city, l.state, l.country, l.address].filter(Boolean).join(' ').toLowerCase().includes(q),
      )
    }
    if (filters.status) rows = rows.filter((l) => l.status === filters.status)
    if (filters.verificationStatus) {
      rows = rows.filter((l) => l.verificationStatus === filters.verificationStatus)
    }
    if (filters.qualificationStatus) {
      rows = rows.filter((l) => l.qualificationStatus === filters.qualificationStatus)
    }
    if (filters.qualityClassification) {
      rows = rows.filter((l) => l.qualityClassification === filters.qualityClassification)
    }
    if (filters.qualityMin != null) {
      rows = rows.filter((l) => l.qualityScore != null && l.qualityScore >= filters.qualityMin!)
    }
    if (filters.qualityMax != null) {
      rows = rows.filter((l) => l.qualityScore != null && l.qualityScore <= filters.qualityMax!)
    }
    if (filters.trustMin != null) {
      rows = rows.filter((l) => l.trustScore != null && l.trustScore >= filters.trustMin!)
    }
    if (filters.trustMax != null) {
      rows = rows.filter((l) => l.trustScore != null && l.trustScore <= filters.trustMax!)
    }
    if (filters.intentMin != null) {
      rows = rows.filter((l) => l.intentScore != null && l.intentScore >= filters.intentMin!)
    }
    if (filters.confidenceMin != null) {
      rows = rows.filter((l) => {
        const r = seedData.leadQualificationResults.find((x) => x.leadId === l.id)
        return r?.confidence != null && r.confidence >= filters.confidenceMin!
      })
    }
    if (filters.priority) {
      rows = rows.filter((l) => l.priority === filters.priority)
    }
    if (filters.relevanceMin != null) {
      rows = rows.filter(
        (l) => l.relevanceScore != null && l.relevanceScore >= filters.relevanceMin!,
      )
    }
    if (filters.source) {
      rows = rows.filter((l) =>
        l.sourceProvider.toLowerCase().includes(filters.source!.toLowerCase()),
      )
    }
    if (filters.savedOnly) rows = rows.filter((l) => l.isSaved)
    if (filters.deliveryStatus) {
      rows = rows.filter((l) => l.deliveryStatus === filters.deliveryStatus)
    }
    if (filters.inboxView === 'new_today' || filters.newToday) {
      const tz =
        filters.timezone ||
        seedData.campaigns.find((c) => c.id === filters.campaignId)?.timezone ||
        ctx.user.timezone ||
        'Asia/Kolkata'
      rows = rows.filter((l) => isSameTimezoneDay(l.createdAt, tz))
    }
    if (filters.inboxView === 'verified') {
      rows = rows.filter(
        (l) =>
          l.verificationStatus === 'verified' || l.verificationStatus === 'partially_verified',
      )
    }
    if (filters.inboxView === 'qualified') {
      rows = rows.filter(
        (l) =>
          l.qualificationStatus === 'qualified' ||
          l.qualificationStatus === 'partially_qualified',
      )
    }
    if (filters.inboxView === 'high_quality') {
      rows = rows.filter(
        (l) =>
          l.qualityClassification === 'excellent' || l.qualityClassification === 'high',
      )
    }
    if (filters.inboxView === 'recommended') {
      rows = rows.filter(
        (l) =>
          (l.verificationStatus === 'verified' ||
            l.verificationStatus === 'partially_verified') &&
          l.qualityScore != null &&
          l.qualityScore >= 65 &&
          (l.relevanceScore == null || l.relevanceScore >= 55) &&
          l.duplicateRisk !== 'HIGH' &&
          l.qualificationStatus !== 'unqualified',
      )
    }
    if (filters.inboxView === 'saved') rows = rows.filter((l) => l.isSaved)
    if (filters.inboxView === 'viewed') {
      rows = rows.filter((l) => l.deliveryStatus === 'viewed')
    }
    if (filters.search) {
      const q = filters.search.toLowerCase()
      rows = rows.filter((l) =>
        [l.businessName, l.companyName, l.email, l.phone, l.website]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
          .includes(q),
      )
    }

    const sortBy = filters.sortBy ?? 'newest'
    const verificationScore = (leadId: string) =>
      seedData.leadVerificationResults.find((r) => r.leadId === leadId)?.confidenceScore ?? -1

    rows = [...rows].sort((a, b) => {
      switch (sortBy) {
        case 'oldest':
          return a.createdAt.localeCompare(b.createdAt)
        case 'quality_desc':
          return (b.qualityScore ?? -1) - (a.qualityScore ?? -1)
        case 'quality_asc':
          return (a.qualityScore ?? 999) - (b.qualityScore ?? 999)
        case 'relevance_desc':
          return (b.relevanceScore ?? -1) - (a.relevanceScore ?? -1)
        case 'verification_desc':
          return verificationScore(b.id) - verificationScore(a.id)
        case 'trust_desc':
          return (b.trustScore ?? -1) - (a.trustScore ?? -1)
        case 'intent_desc':
          return (b.intentScore ?? -1) - (a.intentScore ?? -1)
        case 'confidence_desc': {
          const ca =
            seedData.leadQualificationResults.find((r) => r.leadId === a.id)?.confidence ?? -1
          const cb =
            seedData.leadQualificationResults.find((r) => r.leadId === b.id)?.confidence ?? -1
          return cb - ca
        }
        case 'recently_verified':
          return (b.lastVerifiedAt ?? '').localeCompare(a.lastVerifiedAt ?? '')
        case 'newest':
        default:
          return b.createdAt.localeCompare(a.createdAt)
      }
    })

    return rows
  },

  async getLead(leadId: string): Promise<Lead> {
    await delay(20)
    const ctx = requireAuthContext()
    requirePermission(ctx, 'lead.view')
    const lead = seedData.leads.find((l) => l.id === leadId)
    if (!lead || lead.tenantId !== ctx.tenant.id) {
      throw new AppError('Lead not found', { code: 'not_found', status: 404 })
    }
    return lead
  },

  async getSourceRecord(leadId: string): Promise<LeadSourceRecord | null> {
    await delay(10)
    const ctx = requireAuthContext()
    requirePermission(ctx, 'lead.view')
    ensureSeedArrays()
    await this.getLead(leadId)
    return seedData.leadSourceRecords.find((s) => s.leadId === leadId) ?? null
  },

  async listActivities(leadId: string) {
    await delay(10)
    const ctx = requireAuthContext()
    requirePermission(ctx, 'lead.view')
    await this.getLead(leadId)
    return seedData.leadActivities.filter(
      (a) => a.leadId === leadId && a.tenantId === ctx.tenant.id,
    )
  },
}
