import type {
  Campaign,
  Lead,
  LeadVerificationResult,
  QualificationPolicy,
  QualificationStatus,
  AiClassification,
} from '@/types'
import { strictnessAdjustments } from '@/config/qualification'
import { verificationPolicyService } from '@/services/verification/verificationPolicyService'

export interface RuleEngineInput {
  lead: Lead
  campaign: Campaign
  verification: LeadVerificationResult | null
  qualityScore: number | null
  relevanceScore: number | null
  intentScore: number | null
  classification: AiClassification | null
  qualificationStatus: QualificationStatus
  policy: QualificationPolicy | null
  missingInformation: string[]
}

export interface RuleEngineResult {
  qualityScore: number | null
  classification: AiClassification | null
  qualificationStatus: QualificationStatus
  capped: boolean
  rejected: boolean
  reasons: string[]
}

/**
 * Deterministic rules that AI cannot override.
 */
export const qualificationRuleEngine = {
  apply(input: RuleEngineInput): RuleEngineResult {
    const reasons: string[] = []
    let qualityScore = input.qualityScore
    let classification = input.classification
    let qualificationStatus = input.qualificationStatus
    let capped = false
    let rejected = false

    // Hard: archived campaigns cannot be qualified
    if (input.campaign.status === 'archived') {
      rejected = true
      reasons.push('Campaign is archived — qualification is blocked.')
      return {
        qualityScore: null,
        classification: 'REVIEW',
        qualificationStatus: 'requires_review',
        capped: true,
        rejected: true,
        reasons,
      }
    }

    // Excluded keywords
    const hay = [input.lead.businessName, input.lead.description, input.lead.industry]
      .filter(Boolean)
      .join(' ')
      .toLowerCase()
    const excluded = input.campaign.targeting.excludeKeywords ?? []
    if (excluded.some((k) => k && hay.includes(k.toLowerCase()))) {
      qualityScore = qualityScore != null ? Math.min(qualityScore, 35) : 35
      classification = 'LOW'
      qualificationStatus = 'unqualified'
      capped = true
      reasons.push('Excluded keyword matched — score capped / downgraded.')
    }

    // Location mismatch cap
    const locNeg =
      input.relevanceScore != null &&
      input.relevanceScore < 40 &&
      Boolean(input.lead.city || input.lead.state)
    if (locNeg) {
      if (qualityScore != null) {
        qualityScore = Math.min(qualityScore, 55)
        capped = true
        reasons.push('Weak location/category fit — quality capped.')
      }
    }

    // Verification failed → cannot be HIGH
    if (input.verification?.status === 'failed') {
      if (classification === 'HIGH') {
        classification = 'REVIEW'
        reasons.push('Verification failed — HIGH classification prevented.')
      }
      if (qualityScore != null && qualityScore >= 80) {
        qualityScore = Math.min(qualityScore, 59)
        capped = true
        reasons.push('Verification failed — quality capped below HIGH band.')
      }
      if (qualificationStatus === 'qualified') {
        qualificationStatus = 'requires_review'
      }
    }

    // Policy gates
    const policy = input.policy
    if (policy) {
      const adj = strictnessAdjustments(policy.strictness)
      const minQuality = policy.minimumQualityScore + adj.minQualityDelta

      if (
        policy.requireVerification &&
        input.verification &&
        input.verification.status !== 'verified' &&
        input.verification.status !== 'partially_verified'
      ) {
        if (classification === 'HIGH') classification = 'REVIEW'
        reasons.push('Policy requires verification evidence.')
      }

      if (policy.requireContact && !input.lead.email && !input.lead.phone) {
        qualificationStatus = 'insufficient_data'
        classification = 'REVIEW'
        reasons.push('Policy requires contact information.')
      }

      if (policy.requireLocationMatch && input.relevanceScore != null && input.relevanceScore < 50) {
        if (qualityScore != null) qualityScore = Math.min(qualityScore, minQuality - 1)
        capped = true
        reasons.push('Policy requires location match.')
      }

      if (
        input.lead.trustScore != null &&
        input.lead.trustScore < policy.minimumTrustScore
      ) {
        if (classification === 'HIGH') classification = 'MEDIUM'
        reasons.push('Trust Score below policy minimum.')
      }

      if (qualityScore != null && qualityScore < minQuality) {
        if (classification === 'HIGH') classification = 'MEDIUM'
      }

      if (classification && !policy.allowedClassifications.includes(classification)) {
        if (!adj.allowLow && classification === 'LOW') {
          classification = 'REVIEW'
        } else if (classification === 'HIGH' && !policy.allowedClassifications.includes('HIGH')) {
          classification = 'MEDIUM'
        }
        reasons.push('Classification adjusted to policy allow-list.')
      }
    }

    // Verification delivery/policy awareness (hard isolation already elsewhere)
    void verificationPolicyService

    // Insufficient data
    if (input.missingInformation.length >= 3 && qualityScore == null) {
      qualificationStatus = 'insufficient_data'
      classification = 'REVIEW'
      reasons.push('Insufficient information for confident qualification.')
    }

    return {
      qualityScore,
      classification,
      qualificationStatus,
      capped,
      rejected,
      reasons,
    }
  },
}
