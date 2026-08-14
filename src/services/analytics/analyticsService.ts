import type { BusinessAnalyticsSnapshot } from '@/types'
import { seedData } from '@/data/seed'
import { AppError } from '@/lib/errors'
import {
  delay,
  requireAuthContext,
  requirePermission,
} from '@/services/session/context'
import { permissionService } from '@/services/permissions/permissionService'
import { businessService } from '@/services/business/businessService'

export interface TenantAnalyticsSnapshot {
  scope: 'tenant' | 'business'
  businessId: string | null
  businesses: number
  totalCampaigns: number
  activeCampaigns: number
  totalLeads: number
  newLeads: number
  verifiedLeads: number
  qualifiedLeads: number
  averageQualityScore: number | null
  creditsUsed: number
  byBusiness: BusinessAnalyticsSnapshot[]
}

export interface CampaignAnalyticsSnapshot {
  campaignId: string
  campaignName: string
  businessId: string
  businessName: string
  totalLeads: number
  verifiedLeads: number
  qualifiedLeads: number
  averageQualityScore: number | null
  creditsUsed: number
  scheduleEnabled: boolean
  nextRunAt: string | null
  lastRunAt: string | null
}

/**
 * Aggregation hierarchy: Tenant → Business → Campaign → Lead
 * Server-side filtering — never trust client aggregates.
 */
export const analyticsService = {
  async getTenantDashboard(filterBusinessId?: string | null): Promise<TenantAnalyticsSnapshot> {
    await delay(15)
    const ctx = requireAuthContext()
    requirePermission(ctx, 'analytics.view')

    const businesses = seedData.businesses.filter(
      (b) =>
        b.tenantId === ctx.tenant.id &&
        !b.deletedAt &&
        b.status !== 'archived' &&
        permissionService.canAccessBusiness(b.id),
    )
    const scoped =
      filterBusinessId && filterBusinessId !== 'all'
        ? businesses.filter((b) => b.id === filterBusinessId)
        : businesses

    if (filterBusinessId && filterBusinessId !== 'all' && scoped.length === 0) {
      throw new AppError('Business not found', { code: 'not_found', status: 404 })
    }

    const businessIds = new Set(scoped.map((b) => b.id))
    const campaigns = seedData.campaigns.filter(
      (c) => c.tenantId === ctx.tenant.id && businessIds.has(c.businessId),
    )
    const leads = seedData.leads.filter(
      (l) => l.tenantId === ctx.tenant.id && businessIds.has(l.businessId),
    )
    const scores = leads
      .map((l) => (l as { qualityScore?: number | null }).qualityScore)
      .filter((s): s is number => typeof s === 'number')
    const creditsUsed = seedData.creditTransactions
      .filter(
        (t) =>
          t.tenantId === ctx.tenant.id &&
          t.amount < 0 &&
          (t.businessId == null || businessIds.has(t.businessId)),
      )
      .reduce((sum, t) => sum + Math.abs(t.amount), 0)

    const byBusiness: BusinessAnalyticsSnapshot[] = []
    for (const b of scoped) {
      byBusiness.push(await businessService.getAnalytics(b.id))
    }

    return {
      scope: filterBusinessId && filterBusinessId !== 'all' ? 'business' : 'tenant',
      businessId: filterBusinessId && filterBusinessId !== 'all' ? filterBusinessId : null,
      businesses: scoped.length,
      totalCampaigns: campaigns.length,
      activeCampaigns: campaigns.filter((c) => c.status === 'active').length,
      totalLeads: leads.length,
      newLeads: leads.filter((l) => l.status === 'new' || l.status === 'discovered').length,
      verifiedLeads: leads.filter(
        (l) =>
          l.verificationStatus === 'verified' || l.verificationStatus === 'partially_verified',
      ).length,
      qualifiedLeads: leads.filter(
        (l) => (l as { qualificationStatus?: string }).qualificationStatus === 'qualified',
      ).length,
      averageQualityScore:
        scores.length === 0
          ? null
          : Math.round(scores.reduce((a, b) => a + b, 0) / scores.length),
      creditsUsed,
      byBusiness,
    }
  },

  async getCampaignAnalytics(campaignId: string): Promise<CampaignAnalyticsSnapshot> {
    await delay(10)
    const ctx = requireAuthContext()
    requirePermission(ctx, 'analytics.view')
    const campaign = seedData.campaigns.find((c) => c.id === campaignId)
    if (!campaign || campaign.tenantId !== ctx.tenant.id) {
      throw new AppError('Campaign not found', { code: 'not_found', status: 404 })
    }
    if (!permissionService.canAccessBusiness(campaign.businessId)) {
      throw new AppError('Campaign not found', { code: 'not_found', status: 404 })
    }
    const business = seedData.businesses.find((b) => b.id === campaign.businessId)
    const leads = seedData.leads.filter(
      (l) => l.tenantId === ctx.tenant.id && l.campaignId === campaignId,
    )
    // Prefer campaign-specific scores from lead_campaigns when present
    const links = (seedData.leadCampaigns ?? []).filter(
      (lc) => lc.tenantId === ctx.tenant.id && lc.campaignId === campaignId,
    )
    const scores = (
      links.length
        ? links.map((l) => l.qualityScore)
        : leads.map((l) => (l as { qualityScore?: number | null }).qualityScore)
    ).filter((s): s is number => typeof s === 'number')

    const creditsUsed = seedData.creditTransactions
      .filter((t) => t.tenantId === ctx.tenant.id && t.campaignId === campaignId && t.amount < 0)
      .reduce((sum, t) => sum + Math.abs(t.amount), 0)

    return {
      campaignId: campaign.id,
      campaignName: campaign.name,
      businessId: campaign.businessId,
      businessName: business?.name ?? '—',
      totalLeads: Math.max(leads.length, links.length),
      verifiedLeads: leads.filter(
        (l) =>
          l.verificationStatus === 'verified' || l.verificationStatus === 'partially_verified',
      ).length,
      qualifiedLeads: links.filter((l) => l.qualificationStatus === 'qualified').length ||
        leads.filter(
          (l) => (l as { qualificationStatus?: string }).qualificationStatus === 'qualified',
        ).length,
      averageQualityScore:
        scores.length === 0
          ? null
          : Math.round(scores.reduce((a, b) => a + b, 0) / scores.length),
      creditsUsed,
      scheduleEnabled: Boolean(campaign.scheduleEnabled),
      nextRunAt: campaign.nextRunAt ?? null,
      lastRunAt: campaign.lastRunAt ?? null,
    }
  },

  async getCreditUsageByBusiness(): Promise<
    Array<{ businessId: string; businessName: string; creditsUsed: number }>
  > {
    await delay(10)
    const ctx = requireAuthContext()
    requirePermission(ctx, 'analytics.view')
    const map = new Map<string, number>()
    for (const t of seedData.creditTransactions) {
      if (t.tenantId !== ctx.tenant.id || t.amount >= 0) continue
      const bid = t.businessId
      if (!bid || !permissionService.canAccessBusiness(bid)) continue
      map.set(bid, (map.get(bid) ?? 0) + Math.abs(t.amount))
    }
    return [...map.entries()].map(([businessId, creditsUsed]) => ({
      businessId,
      businessName:
        seedData.businesses.find((b) => b.id === businessId)?.name ?? businessId,
      creditsUsed,
    }))
  },
}
