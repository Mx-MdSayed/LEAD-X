import type {
  LeadCanonicalSource,
  LeadFieldSource,
  LeadDiscoveryHistoryEntry,
  DiscoveryResult,
} from '@/types/discovery'
import { seedData } from '@/data/seed'
import { AppError } from '@/lib/errors'
import {
  delay,
  requireAuthContext,
  requirePermission,
} from '@/services/session/context'
import { permissionService } from '@/services/permissions/permissionService'

function ensureArrays() {
  if (!seedData.leadCanonicalSources) seedData.leadCanonicalSources = []
  if (!seedData.leadFieldSources) seedData.leadFieldSources = []
  if (!seedData.leadDiscoveryHistory) seedData.leadDiscoveryHistory = []
}

function hashValue(value: string): string {
  let h = 0
  for (let i = 0; i < value.length; i++) {
    h = (h << 5) - h + value.charCodeAt(i)
    h |= 0
  }
  return `vh_${Math.abs(h).toString(16)}`
}

/**
 * Canonical multi-source attribution + field provenance foundation.
 * Cross-business sharing remains disabled elsewhere.
 */
export const leadSourceService = {
  async attachSource(input: {
    leadId: string
    businessId: string
    result: DiscoveryResult
  }): Promise<LeadCanonicalSource> {
    await delay(5)
    ensureArrays()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'lead.update')
    if (!permissionService.canAccessBusiness(input.businessId)) {
      throw new AppError('Lead not found', { code: 'not_found', status: 404 })
    }

    const existing = seedData.leadCanonicalSources.find(
      (s) =>
        s.leadId === input.leadId &&
        s.provider === input.result.provider &&
        s.externalId === input.result.externalId,
    )
    const now = new Date().toISOString()
    if (existing) {
      existing.lastSeenAt = now
      existing.updatedAt = now
      if (input.result.sourceUrl) existing.sourceUrl = input.result.sourceUrl
      return existing
    }

    const row: LeadCanonicalSource = {
      id: `lsrc_${crypto.randomUUID()}`,
      leadId: input.leadId,
      tenantId: ctx.tenant.id,
      businessId: input.businessId,
      provider: input.result.provider,
      externalId: input.result.externalId,
      sourceUrl: input.result.sourceUrl,
      sourceName: input.result.provider,
      firstSeenAt: now,
      lastSeenAt: now,
      metadata: input.result.rawMetadata,
      createdAt: now,
      updatedAt: now,
    }
    seedData.leadCanonicalSources.unshift(row)

    // Field provenance for non-empty fields (store hashes only)
    const fields: Array<[string, string | null]> = [
      ['businessName', input.result.businessName],
      ['phone', input.result.phone],
      ['email', input.result.email],
      ['website', input.result.website],
      ['address', input.result.address],
    ]
    for (const [fieldName, value] of fields) {
      if (!value) continue
      seedData.leadFieldSources.unshift({
        id: `lfs_${crypto.randomUUID()}`,
        leadId: input.leadId,
        tenantId: ctx.tenant.id,
        fieldName,
        valueHash: hashValue(value.toLowerCase()),
        sourceId: row.id,
        source: input.result.provider,
        observedAt: now,
      } satisfies LeadFieldSource)
    }

    return row
  },

  async listSourcesForLead(leadId: string): Promise<LeadCanonicalSource[]> {
    await delay(5)
    ensureArrays()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'lead.view')
    const lead = seedData.leads.find((l) => l.id === leadId)
    if (!lead || lead.tenantId !== ctx.tenant.id) {
      throw new AppError('Lead not found', { code: 'not_found', status: 404 })
    }
    if (!permissionService.canAccessBusiness(lead.businessId)) {
      throw new AppError('Lead not found', { code: 'not_found', status: 404 })
    }
    return seedData.leadCanonicalSources.filter(
      (s) => s.tenantId === ctx.tenant.id && s.leadId === leadId,
    )
  },

  async listFieldProvenance(leadId: string): Promise<LeadFieldSource[]> {
    await delay(5)
    ensureArrays()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'lead.view')
    return seedData.leadFieldSources.filter(
      (s) => s.tenantId === ctx.tenant.id && s.leadId === leadId,
    )
  },

  recordHistory(input: {
    leadId: string
    campaignId: string
    tenantId: string
    provider: string
    externalId: string | null
    queryHash: string
  }): LeadDiscoveryHistoryEntry {
    ensureArrays()
    const existing = seedData.leadDiscoveryHistory.find(
      (h) =>
        h.leadId === input.leadId &&
        h.campaignId === input.campaignId &&
        h.provider === input.provider &&
        h.externalId === input.externalId,
    )
    if (existing) return existing
    const row: LeadDiscoveryHistoryEntry = {
      id: `ldh_${crypto.randomUUID()}`,
      leadId: input.leadId,
      campaignId: input.campaignId,
      tenantId: input.tenantId,
      provider: input.provider,
      externalId: input.externalId,
      queryHash: input.queryHash,
      discoveredAt: new Date().toISOString(),
    }
    seedData.leadDiscoveryHistory.unshift(row)
    return row
  },

  hasSeenIdentity(input: {
    campaignId: string
    provider: string
    externalId: string
  }): boolean {
    ensureArrays()
    return seedData.leadDiscoveryHistory.some(
      (h) =>
        h.campaignId === input.campaignId &&
        h.provider === input.provider &&
        h.externalId === input.externalId,
    )
  },

  mergeFieldsPreferStronger(
    existing: { phone: string | null; email: string | null; website: string | null; address: string | null },
    incoming: { phone: string | null; email: string | null; website: string | null; address: string | null },
  ) {
    // Do not overwrite stronger evidence with weaker/empty
    return {
      phone: existing.phone || incoming.phone,
      email: existing.email || incoming.email,
      website: existing.website || incoming.website,
      address: existing.address || incoming.address,
    }
  },
}
