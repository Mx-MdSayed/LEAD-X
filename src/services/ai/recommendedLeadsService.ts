import type { Lead } from '@/types'
import { seedData } from '@/data/seed'
import {
  delay,
  requireAuthContext,
  requirePermission,
} from '@/services/session/context'
import { deliveryPolicyService } from '@/services/verification/deliveryPolicyService'
import { qualificationPolicyService } from './qualificationPolicyService'

/**
 * Recommended Leads — verified + high relevance/quality + acceptable risk + policy.
 * Never labeled "guaranteed leads".
 */
export const recommendedLeadsService = {
  async list(filters?: {
    businessId?: string | null
    campaignId?: string | null
    limit?: number
  }): Promise<Lead[]> {
    await delay(15)
    const ctx = requireAuthContext()
    requirePermission(ctx, 'lead.view')
    let rows = seedData.leads.filter((l) => l.tenantId === ctx.tenant.id)
    if (filters?.businessId) rows = rows.filter((l) => l.businessId === filters.businessId)
    if (filters?.campaignId) rows = rows.filter((l) => l.campaignId === filters.campaignId)

    const out: Lead[] = []
    for (const lead of rows) {
      if (
        lead.verificationStatus !== 'verified' &&
        lead.verificationStatus !== 'partially_verified'
      ) {
        continue
      }
      if (lead.qualityScore == null || lead.qualityScore < 65) continue
      if (lead.relevanceScore != null && lead.relevanceScore < 55) continue
      if ((lead as Lead & { riskHint?: number }).duplicateRisk === 'HIGH') continue
      if (lead.leadSegment === 'INSUFFICIENT_DATA' || lead.leadSegment === 'LOW_MATCH') continue

      const policy = qualificationPolicyService.resolve({
        tenantId: lead.tenantId,
        businessId: lead.businessId,
        campaignId: lead.campaignId,
      })
      if (lead.trustScore != null && lead.trustScore < policy.minimumTrustScore) continue
      if (lead.qualityScore < policy.minimumQualityScore) continue
      if (!deliveryPolicyService.canDeliver(lead)) continue

      out.push(lead)
    }

    return out
      .sort((a, b) => (b.qualityScore ?? 0) - (a.qualityScore ?? 0))
      .slice(0, filters?.limit ?? 50)
  },
}
