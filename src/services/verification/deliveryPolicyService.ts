import type {
  DeliveryPolicyEvaluation,
  DeliveryPolicyMode,
  Lead,
  LeadVerificationStatus,
} from '@/types'
import { verificationAdminConfig } from '@/config/verification'
import { verificationPolicyService } from './verificationPolicyService'

/**
 * Delivery gate — verification status ≠ quality ≠ conversion.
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

    if (policy === 'ONLY_VERIFIED') {
      const allowed = status === 'verified'
      return {
        allowed,
        policy,
        reason: allowed
          ? 'Lead meets ONLY_VERIFIED delivery policy.'
          : `ONLY_VERIFIED policy requires verified status (current: ${status}).`,
        verificationStatus: status,
      }
    }

    // VERIFIED_OR_PARTIAL
    const allowed = status === 'verified' || status === 'partially_verified'
    return {
      allowed,
      policy,
      reason: allowed
        ? 'Lead meets VERIFIED_OR_PARTIAL delivery policy.'
        : `VERIFIED_OR_PARTIAL policy not met (current: ${status}).`,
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
