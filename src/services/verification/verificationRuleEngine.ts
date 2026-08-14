import type {
  LeadVerificationEvidence,
  LeadVerificationStatus,
  VerificationCheckType,
  VerificationEvaluation,
  VerificationProfileId,
} from '@/types'
import { getVerificationProfile } from '@/config/verification'
import type { CheckOutcome } from './checks'
import { verificationScoreService } from './verificationScoreService'

/**
 * Configurable verification rule engine — not UI-bound.
 */
export const verificationRuleEngine = {
  evaluateLead(input: {
    leadId: string
    tenantId: string
    jobId: string
    outcomes: CheckOutcome[]
    profileId: VerificationProfileId
    providerUnavailable?: boolean
  }): VerificationEvaluation {
    if (input.providerUnavailable) {
      return {
        status: 'unavailable',
        passedChecks: [],
        failedChecks: [],
        unknownChecks: input.outcomes.map((o) => o.checkType),
        evidence: [],
        explanation:
          'Unable to Verify — required verification service/data was unavailable. No failure is asserted against the lead.',
        confidenceScore: null,
      }
    }

    const profile = getVerificationProfile(input.profileId)
    const now = new Date().toISOString()

    const evidence: LeadVerificationEvidence[] = input.outcomes.map((o) => ({
      id: `lve_${crypto.randomUUID()}`,
      leadId: input.leadId,
      tenantId: input.tenantId,
      verificationJobId: input.jobId,
      checkType: o.checkType,
      status: o.status,
      evidence: o.evidence,
      source: o.source,
      sourceUrl: o.sourceUrl,
      checkedAt: now,
      metadata: o.metadata,
    }))

    const passedChecks = input.outcomes
      .filter((o) => o.status === 'pass')
      .map((o) => o.checkType)
    const failedChecks = input.outcomes
      .filter((o) => o.status === 'fail')
      .map((o) => o.checkType)
    const unknownChecks = input.outcomes
      .filter((o) => o.status === 'unknown' || o.status === 'not_checked')
      .map((o) => o.checkType)

    const hardFail = profile.hardFailChecks.some((c) => failedChecks.includes(c))
    const requiredPassed = profile.requiredChecks.filter((c) => passedChecks.includes(c)).length

    let status: LeadVerificationStatus
    if (hardFail) {
      status = 'failed'
    } else if (
      requiredPassed >= profile.minPassedForVerified &&
      failedChecks.length === 0
    ) {
      status = 'verified'
    } else if (passedChecks.length > 0 && (failedChecks.length > 0 || unknownChecks.length > 0)) {
      status = 'partially_verified'
    } else if (passedChecks.length > 0 && failedChecks.length === 0) {
      status = requiredPassed >= profile.minPassedForVerified ? 'verified' : 'partially_verified'
    } else if (failedChecks.length > 0 && passedChecks.length === 0) {
      status = 'failed'
    } else {
      status = 'unavailable'
    }

    const confidenceScore = verificationScoreService.computeConfidence({
      outcomes: input.outcomes,
      status,
    })

    const explanation = buildExplanation(status, passedChecks, failedChecks, unknownChecks)

    return {
      status,
      passedChecks,
      failedChecks,
      unknownChecks,
      evidence,
      explanation,
      confidenceScore,
    }
  },
}

function buildExplanation(
  status: LeadVerificationStatus,
  passed: VerificationCheckType[],
  failed: VerificationCheckType[],
  unknown: VerificationCheckType[],
): string {
  const label =
    status === 'verified'
      ? 'Verified'
      : status === 'partially_verified'
        ? 'Partially Verified'
        : status === 'failed'
          ? 'Failed'
          : status === 'unavailable'
            ? 'Unable to Verify'
            : status

  const lines = [
    `${label}`,
    '',
    passed.length ? `Passed:\n${passed.map((c) => `✓ ${labelCheck(c)}`).join('\n')}` : 'Passed: none',
    failed.length ? `Failed:\n${failed.map((c) => `✗ ${labelCheck(c)}`).join('\n')}` : '',
    unknown.length
      ? `Unknown / not checked:\n${unknown.map((c) => `• ${labelCheck(c)}`).join('\n')}`
      : '',
    '',
    'Verification is evidence-based and is not a conversion guarantee.',
  ]
  return lines.filter(Boolean).join('\n')
}

function labelCheck(check: VerificationCheckType): string {
  return check.replace(/_/g, ' ')
}
