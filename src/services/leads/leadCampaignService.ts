import type { LeadCampaign, PaginatedResult } from '@/types'
import { seedData } from '@/data/seed'
import { AppError } from '@/lib/errors'
import {
  delay,
  requireAuthContext,
  requirePermission,
  requireTenantBusiness,
} from '@/services/session/context'
import { AUDIT_ACTIONS } from '@/types'
import { permissionService } from '@/services/permissions/permissionService'

function ensureLeadCampaigns() {
  if (!seedData.leadCampaigns) seedData.leadCampaigns = []
}

/**
 * Shared master-lead + campaign relationship.
 * Default: cross-business sharing DISABLED — links are explicit only.
 * Campaign-specific qualification/quality lives on the relationship, not only on the lead.
 */
export const leadCampaignService = {
  async linkLeadToCampaign(input: {
    leadId: string
    campaignId: string
    qualityScore?: number | null
    qualificationStatus?: string | null
    deliveryStatus?: string | null
    verificationStatus?: string | null
  }): Promise<LeadCampaign> {
    await delay(10)
    ensureLeadCampaigns()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'lead.update')

    const lead = seedData.leads.find((l) => l.id === input.leadId)
    if (!lead || lead.tenantId !== ctx.tenant.id) {
      throw new AppError('Lead not found', { code: 'not_found', status: 404 })
    }
    const campaign = seedData.campaigns.find((c) => c.id === input.campaignId)
    if (!campaign || campaign.tenantId !== ctx.tenant.id) {
      throw new AppError('Campaign not found', { code: 'not_found', status: 404 })
    }
    // Cross-business sharing disabled by default
    if (lead.businessId !== campaign.businessId) {
      throw new AppError(
        'Cross-business lead sharing is disabled. Lead and campaign must belong to the same business.',
        { code: 'forbidden', status: 403 },
      )
    }
    requireTenantBusiness(ctx, campaign.businessId, { allowArchived: true })
    if (!permissionService.canAccessBusiness(campaign.businessId)) {
      throw new AppError('Lead not found', { code: 'not_found', status: 404 })
    }

    const existing = seedData.leadCampaigns.find(
      (lc) => lc.leadId === input.leadId && lc.campaignId === input.campaignId,
    )
    const now = new Date().toISOString()
    if (existing) {
      existing.lastSeenAt = now
      if (input.qualityScore !== undefined) existing.qualityScore = input.qualityScore
      if (input.qualificationStatus !== undefined)
        existing.qualificationStatus = input.qualificationStatus
      if (input.deliveryStatus !== undefined) existing.deliveryStatus = input.deliveryStatus
      if (input.verificationStatus !== undefined)
        existing.verificationStatus = input.verificationStatus
      existing.updatedAt = now
      return existing
    }

    const row: LeadCampaign = {
      id: `lc_${crypto.randomUUID()}`,
      tenantId: ctx.tenant.id,
      businessId: campaign.businessId,
      leadId: lead.id,
      campaignId: campaign.id,
      firstDiscoveredAt: now,
      lastSeenAt: now,
      qualificationStatus: input.qualificationStatus ?? null,
      qualityScore: input.qualityScore ?? null,
      deliveryStatus: input.deliveryStatus ?? null,
      verificationStatus: input.verificationStatus ?? lead.verificationStatus ?? null,
      createdAt: now,
      updatedAt: now,
    }
    seedData.leadCampaigns.unshift(row)
    seedData.auditLogs.unshift({
      id: `audit_${crypto.randomUUID()}`,
      userId: ctx.user.id,
      tenantId: ctx.tenant.id,
      businessId: campaign.businessId,
      action: AUDIT_ACTIONS.LEAD_CAMPAIGN_LINKED,
      entityType: 'lead_campaign',
      entityId: row.id,
      metadata: { leadId: lead.id, campaignId: campaign.id },
      timestamp: now,
      ipAddress: null,
    })
    return row
  },

  async listForLead(leadId: string): Promise<LeadCampaign[]> {
    await delay(10)
    ensureLeadCampaigns()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'lead.view')
    const lead = seedData.leads.find((l) => l.id === leadId)
    if (!lead || lead.tenantId !== ctx.tenant.id) {
      throw new AppError('Lead not found', { code: 'not_found', status: 404 })
    }
    if (!permissionService.canAccessBusiness(lead.businessId)) {
      throw new AppError('Lead not found', { code: 'not_found', status: 404 })
    }
    return seedData.leadCampaigns.filter(
      (lc) => lc.tenantId === ctx.tenant.id && lc.leadId === leadId,
    )
  },

  async listForCampaign(
    campaignId: string,
    options?: { page?: number; pageSize?: number },
  ): Promise<PaginatedResult<LeadCampaign>> {
    await delay(10)
    ensureLeadCampaigns()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'lead.view')
    const campaign = seedData.campaigns.find((c) => c.id === campaignId)
    if (!campaign || campaign.tenantId !== ctx.tenant.id) {
      throw new AppError('Campaign not found', { code: 'not_found', status: 404 })
    }
    if (!permissionService.canAccessBusiness(campaign.businessId)) {
      throw new AppError('Campaign not found', { code: 'not_found', status: 404 })
    }
    const page = options?.page ?? 1
    const pageSize = Math.min(options?.pageSize ?? 25, 100)
    const all = seedData.leadCampaigns.filter(
      (lc) => lc.tenantId === ctx.tenant.id && lc.campaignId === campaignId,
    )
    const start = (page - 1) * pageSize
    const data = all.slice(start, start + pageSize)
    return {
      data,
      total: all.length,
      page,
      pageSize,
      hasMore: start + pageSize < all.length,
    }
  },

  /**
   * Bootstrap relationships from existing 1:1 lead.campaignId for demo/dev.
   * Idempotent.
   */
  bootstrapFromLeads(tenantId?: string): number {
    ensureLeadCampaigns()
    let created = 0
    for (const lead of seedData.leads) {
      if (tenantId && lead.tenantId !== tenantId) continue
      if (!lead.campaignId) continue
      const exists = seedData.leadCampaigns.some(
        (lc) => lc.leadId === lead.id && lc.campaignId === lead.campaignId,
      )
      if (exists) continue
      const now = lead.createdAt
      seedData.leadCampaigns.push({
        id: `lc_${crypto.randomUUID()}`,
        tenantId: lead.tenantId,
        businessId: lead.businessId,
        leadId: lead.id,
        campaignId: lead.campaignId,
        firstDiscoveredAt: now,
        lastSeenAt: lead.updatedAt,
        qualificationStatus:
          (lead as { qualificationStatus?: string | null }).qualificationStatus ?? null,
        qualityScore: (lead as { qualityScore?: number | null }).qualityScore ?? null,
        deliveryStatus: null,
        verificationStatus: lead.verificationStatus ?? null,
        createdAt: now,
        updatedAt: lead.updatedAt,
      })
      created += 1
    }
    return created
  },
}
