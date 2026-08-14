import type { LeadVerificationStatus, VerificationWeights } from '@/types'
import { verificationAdminConfig } from '@/config/verification'
import type { CheckOutcome } from './checks'

/**
 * Verification Confidence Score (0–100).
 * Not a "genuineness percentage". Null when evidence is insufficient.
 */
export const verificationScoreService = {
  computeConfidence(input: {
    outcomes: CheckOutcome[]
    status: LeadVerificationStatus
    weights?: VerificationWeights
  }): number | null {
    if (
      input.status === 'unavailable' ||
      input.status === 'unverifiable' ||
      input.status === 'expired' ||
      input.status === 'pending' ||
      input.status === 'in_progress'
    ) {
      return null
    }

    const weights = input.weights ?? verificationAdminConfig.weights
    const scored = input.outcomes.filter((o) => o.status === 'pass' || o.status === 'fail')
    if (scored.length < 2) {
      // Insufficient evidence to invent a score
      return null
    }

    let earned = 0
    let possible = 0

    const map: Array<{ type: CheckOutcome['checkType']; weight: number }> = [
      { type: 'source', weight: weights.source },
      { type: 'business_identity', weight: weights.businessIdentity },
      { type: 'location', weight: weights.location },
      { type: 'industry', weight: weights.industry },
      { type: 'website', weight: weights.website },
      { type: 'email', weight: weights.contact / 2 },
      { type: 'phone', weight: weights.contact / 2 },
      { type: 'domain', weight: weights.domainConsistency },
      { type: 'duplicate', weight: weights.duplicateStatus },
    ]

    for (const item of map) {
      const outcome = input.outcomes.find((o) => o.checkType === item.type)
      if (!outcome || outcome.status === 'not_checked') continue
      possible += item.weight
      if (outcome.status === 'pass') {
        earned += Math.min(item.weight, outcome.weightContribution || item.weight)
      } else if (outcome.status === 'unknown') {
        earned += item.weight * 0.25
      }
    }

    if (possible <= 0) return null
    return Math.round(Math.min(100, Math.max(0, (earned / possible) * 100)))
  },
}
