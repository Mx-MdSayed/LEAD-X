import type {
  DeliveryPolicyEvaluation,
  DeliveryPolicyMode,
  Lead,
  LeadVerificationStatus,
} from '@/types'
import { verificationAdminConfig } from '@/config/verification'
import { verificationPolicyService } from './verificationPolicyService'
import { qualificationPolicyService } from '@/services/ai/qualificationPolicyService'

/**
 * Delivery gate — verification + optional qualification policy.
 * FAILED leads are not delivered as high-confidence by default.
 */
export const deliveryPolicyService = {
  resolvePolicy(lead: Lead): DeliveryPolicyMode {
    return verificationPolicyService.resolvePolicy({
      tenantId: lead.tenantId,
      businessId: lead.businessId,
      campaignId: lead.campaignId,
    }).deliveryPolicy
  },

  evaluate(lead: Lead, policyOverride?: DeliveryPolicyMode): DeliveryPolicyEvaluation {
    const policy = policyOverride ?? this.resolvePolicy(lead)
    const status = normalizeStatus(lead.verificationStatus)

    if (policy === 'ALL_DISCOVERED') {
      return {
        allowed: true,
        policy,
        reason: 'Delivery policy allows all discovered leads.',
        verificationStatus: status,
      }
    }

    if (status === 'failed') {
      return {
        allowed: false,
        policy,
        reason:
          'Verification failed — lead is not delivered as high-confidence under current policy.',
        verificationStatus: status,
      }
    }

    if (status === 'expired') {
      return {
        allowed: false,
        policy,
        reason: 'Verification expired — re-verification required before premium delivery.',
        verificationStatus: status,
      }
    }

    let allowed =
      policy === 'ONLY_VERIFIED'
        ? status === 'verified'
        : status === 'verified' || status === 'partially_verified'

    // Qualification / quality gate (Prompt 12) — when a campaign policy exists
    const qPolicy = qualificationPolicyService.resolve({
      tenantId: lead.tenantId,
      businessId: lead.businessId,
      campaignId: lead.campaignId,
    })
    if (allowed && qPolicy.id !== 'qpol_default') {
      if (
        qPolicy.requireVerification &&
        status !== 'verified' &&
        status !== 'partially_verified'
      ) {
        allowed = false
      }
      if (
        allowed &&
        lead.qualityScore != null &&
        lead.qualityScore < qPolicy.minimumQualityScore
      ) {
        allowed = false
      }
      if (
        allowed &&
        lead.trustScore != null &&
        lead.trustScore < qPolicy.minimumTrustScore
      ) {
        allowed = false
      }
      if (
        allowed &&
        lead.qualificationStatus === 'unqualified'
      ) {
        allowed = false
      }
    }

    return {
      allowed,
      policy,
      reason: allowed
        ? `Lead meets ${policy} delivery policy${qPolicy.id !== 'qpol_default' ? ' and qualification policy' : ''}.`
        : `Delivery blocked by verification/quality policy (verification: ${status}, quality: ${lead.qualityScore ?? 'n/a'}).`,
      verificationStatus: status,
    }
  },

  canDeliver(lead: Lead, policyOverride?: DeliveryPolicyMode): boolean {
    return this.evaluate(lead, policyOverride).allowed
  },

  defaultPolicy(): DeliveryPolicyMode {
    return verificationAdminConfig.defaultDeliveryPolicy
  },
}

function normalizeStatus(status: LeadVerificationStatus): LeadVerificationStatus {
  if (status === 'unavailable') return 'unverifiable'
  return status
}
