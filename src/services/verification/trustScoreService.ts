import type { DuplicateRiskLevel, TrustScoreBreakdown, TrustScoreWeights } from '@/types'
import { verificationAdminConfig, getSourceReliabilityScore } from '@/config/verification'
import type { CheckOutcome } from './checks'

/**
 * Trust Score (0–100): how reliable/consistent is the available data?
 * Distinct from Verification Confidence and Lead Quality Score.
 * UNKNOWN / NOT_CHECKED signals do not count as FAIL.
 */
export const trustScoreService = {
  compute(input: {
    outcomes: CheckOutcome[]
    sourceProvider?: string | null
    freshnessScore?: number | null
    duplicateRisk?: DuplicateRiskLevel
    weights?: TrustScoreWeights
  }): { trustScore: number | null; breakdown: TrustScoreBreakdown } {
    const weights = input.weights ?? verificationAdminConfig.trustWeights
    const duplicateRisk = input.duplicateRisk ?? deriveDuplicateRisk(input.outcomes)

    const identity = scoreGroup(input.outcomes, ['business_identity'], weights.identity)
    const contact = scoreGroup(input.outcomes, ['email', 'phone'], weights.contact)
    const website = scoreGroup(input.outcomes, ['website', 'domain'], weights.website)
    const location = scoreGroup(
      input.outcomes,
      ['location', 'industry', 'business_type'],
      weights.location,
    )

    const sourceBase = getSourceReliabilityScore(input.sourceProvider ?? 'UNKNOWN')
    const sourceOutcome = input.outcomes.find((o) => o.checkType === 'source')
    let sourceReliability: number | null = sourceBase
    if (sourceOutcome?.status === 'fail') sourceReliability = Math.min(sourceBase, 30)
    else if (sourceOutcome?.status === 'unknown' || sourceOutcome?.status === 'not_checked') {
      sourceReliability = Math.round(sourceBase * 0.7)
    }

    const freshness =
      input.freshnessScore != null
        ? Math.max(0, Math.min(100, input.freshnessScore))
        : 70

    const parts: Array<{ value: number | null; weight: number }> = [
      { value: identity, weight: weights.identity },
      { value: contact, weight: weights.contact },
      { value: website, weight: weights.website },
      { value: location, weight: weights.location },
      { value: sourceReliability, weight: weights.sourceReliability },
      { value: freshness, weight: weights.freshness },
    ]

    const known = parts.filter((p) => p.value != null)
    if (known.length < 2) {
      return {
        trustScore: null,
        breakdown: {
          identity,
          contact,
          website,
          location,
          freshness,
          sourceReliability,
          duplicateRisk,
          total: null,
        },
      }
    }

    let total = Math.round(
      known.reduce((sum, p) => sum + (p.value as number) * p.weight, 0) /
        known.reduce((sum, p) => sum + p.weight, 0),
    )

    if (duplicateRisk === 'HIGH') {
      total = Math.max(0, total - weights.duplicateRiskPenalty)
    } else if (duplicateRisk === 'MEDIUM') {
      total = Math.max(0, total - Math.round(weights.duplicateRiskPenalty / 2))
    }

    total = Math.max(0, Math.min(100, total))

    return {
      trustScore: total,
      breakdown: {
        identity,
        contact,
        website,
        location,
        freshness,
        sourceReliability,
        duplicateRisk,
        total,
      },
    }
  },

  freshnessScoreFromDays(days: number | null): number | null {
    if (days == null) return null
    const { freshMaxDays, recentMaxDays } = verificationAdminConfig.freshnessThresholds
    if (days <= freshMaxDays) return 100
    if (days <= recentMaxDays) {
      const span = recentMaxDays - freshMaxDays
      return Math.round(100 - ((days - freshMaxDays) / span) * 40)
    }
    return Math.max(10, 60 - (days - recentMaxDays))
  },
}

function scoreGroup(
  outcomes: CheckOutcome[],
  types: CheckOutcome['checkType'][],
  _maxWeight: number,
): number | null {
  const relevant = outcomes.filter((o) => types.includes(o.checkType))
  if (!relevant.length) return null
  const scored = relevant.filter((o) => o.status === 'pass' || o.status === 'fail')
  // UNKNOWN / NOT_CHECKED must not be treated as FAIL
  if (!scored.length) return null
  let earned = 0
  for (const o of scored) {
    if (o.status === 'pass') earned += 100
  }
  return Math.round(earned / scored.length)
}

export function deriveDuplicateRisk(outcomes: CheckOutcome[]): DuplicateRiskLevel {
  const dup = outcomes.find((o) => o.checkType === 'duplicate')
  if (!dup) return 'LOW'
  if (dup.status === 'fail') return 'HIGH'
  if (dup.status === 'unknown') return 'MEDIUM'
  return 'LOW'
}
