import type { CampaignDataQualityReport, Lead } from '@/types'
import { seedData } from '@/data/seed'
import {
  delay,
  requireAuthContext,
  requirePermission,
} from '@/services/session/context'

/**
 * Campaign-level data quality report (Prompt 11).
 * Does not claim leads are "genuine".
 */
export const dataQualityReportService = {
  async forCampaign(campaignId: string): Promise<CampaignDataQualityReport> {
    await delay(15)
    const ctx = requireAuthContext()
    requirePermission(ctx, 'lead.view')
    const campaign = seedData.campaigns.find((c) => c.id === campaignId)
    if (!campaign || campaign.tenantId !== ctx.tenant.id) {
      return emptyReport(campaignId)
    }
    const leads = seedData.leads.filter(
      (l) => l.campaignId === campaignId && l.tenantId === ctx.tenant.id,
    )
    return buildReport(campaignId, leads)
  },

  async forBusiness(businessId: string): Promise<CampaignDataQualityReport> {
    await delay(15)
    const ctx = requireAuthContext()
    requirePermission(ctx, 'lead.view')
    const leads = seedData.leads.filter(
      (l) => l.businessId === businessId && l.tenantId === ctx.tenant.id,
    )
    return buildReport(businessId, leads)
  },
}

function emptyReport(campaignId: string): CampaignDataQualityReport {
  return {
    campaignId,
    totalDiscovered: 0,
    verified: 0,
    partiallyVerified: 0,
    unverifiable: 0,
    failed: 0,
    expired: 0,
    pending: 0,
    duplicateRiskHigh: 0,
    missingContact: 0,
    missingWebsite: 0,
    averageTrustScore: null,
    averageQualityScore: null,
  }
}

function buildReport(id: string, leads: Lead[]): CampaignDataQualityReport {
  const trustScores = leads.map((l) => l.trustScore).filter((s): s is number => s != null)
  const qualityScores = leads.map((l) => l.qualityScore).filter((s): s is number => s != null)
  return {
    campaignId: id,
    totalDiscovered: leads.length,
    verified: leads.filter((l) => l.verificationStatus === 'verified').length,
    partiallyVerified: leads.filter((l) => l.verificationStatus === 'partially_verified').length,
    unverifiable: leads.filter(
      (l) => l.verificationStatus === 'unverifiable' || l.verificationStatus === 'unavailable',
    ).length,
    failed: leads.filter((l) => l.verificationStatus === 'failed').length,
    expired: leads.filter((l) => l.verificationStatus === 'expired').length,
    pending: leads.filter(
      (l) => l.verificationStatus === 'pending' || l.verificationStatus === 'in_progress',
    ).length,
    duplicateRiskHigh: leads.filter((l) => l.duplicateRisk === 'HIGH').length,
    missingContact: leads.filter((l) => !l.email && !l.phone).length,
    missingWebsite: leads.filter((l) => !l.website).length,
    averageTrustScore:
      trustScores.length > 0
        ? Math.round(trustScores.reduce((a, b) => a + b, 0) / trustScores.length)
        : null,
    averageQualityScore:
      qualityScores.length > 0
        ? Math.round(qualityScores.reduce((a, b) => a + b, 0) / qualityScores.length)
        : null,
  }
}
