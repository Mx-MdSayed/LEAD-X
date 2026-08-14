import type {
  LeadVerificationSignal,
  SignalStatus,
  VerificationSignalType,
} from '@/types'
import { checkTypeToSignalType } from '@/types'
import type { CheckOutcome } from './checks'
import { getSourceReliabilityScore } from '@/config/verification'
import type { Lead } from '@/types'

/**
 * Map Prompt 05 check outcomes → Prompt 11 verification signals.
 * UNKNOWN must never be coerced to FAIL.
 */
export function outcomesToSignals(input: {
  verificationId: string
  outcomes: CheckOutcome[]
  lead: Lead
  expiresAt: string | null
}): LeadVerificationSignal[] {
  const now = new Date().toISOString()
  const signals: LeadVerificationSignal[] = []

  for (const outcome of input.outcomes) {
    const mapped = checkTypeToSignalType(outcome.checkType)
    if (!mapped) continue
    signals.push({
      id: `lvs_${crypto.randomUUID()}`,
      verificationId: input.verificationId,
      signalType: mapped,
      status: toSignalStatus(outcome.status),
      score: outcome.status === 'pass' ? outcome.weightContribution : null,
      evidence: outcome.evidence,
      provider: outcome.source,
      checkedAt: now,
      expiresAt: input.expiresAt,
      metadata: outcome.metadata,
    })

    // Split contact format vs reachability/deliverability
    if (outcome.checkType === 'email') {
      signals.push({
        id: `lvs_${crypto.randomUUID()}`,
        verificationId: input.verificationId,
        signalType: 'EMAIL_DELIVERABILITY',
        status: 'UNKNOWN',
        score: null,
        evidence:
          'Email deliverability was not confirmed. No unsolicited mail was sent for verification.',
        provider: 'format_check',
        checkedAt: now,
        expiresAt: input.expiresAt,
        metadata: { deliverability: 'UNKNOWN' },
      })
    }
    if (outcome.checkType === 'phone') {
      signals.push({
        id: `lvs_${crypto.randomUUID()}`,
        verificationId: input.verificationId,
        signalType: 'PHONE_REACHABILITY',
        status: 'UNKNOWN',
        score: null,
        evidence:
          'Phone reachability was not checked. Numbers are never called automatically for verification.',
        provider: 'format_check',
        checkedAt: now,
        expiresAt: input.expiresAt,
        metadata: { reachability: 'UNKNOWN' },
      })
    }
  }

  // Source reliability signal
  signals.push({
    id: `lvs_${crypto.randomUUID()}`,
    verificationId: input.verificationId,
    signalType: 'SOURCE_RELIABILITY',
    status: 'PASS',
    score: getSourceReliabilityScore(input.lead.sourceProvider),
    evidence: `Source reliability score for ${input.lead.sourceProvider} (historical data-source reliability — not genuineness).`,
    provider: 'config',
    checkedAt: now,
    expiresAt: input.expiresAt,
    metadata: { provider: input.lead.sourceProvider },
  })

  // Address signal from lead fields
  signals.push(buildAddressSignal(input.verificationId, input.lead, now, input.expiresAt))

  // Data freshness
  const firstSeen = input.lead.createdAt
  const days = Math.floor((Date.now() - new Date(firstSeen).getTime()) / 86400000)
  const freshnessStatus: SignalStatus =
    days <= 30 ? 'PASS' : days <= 90 ? 'PARTIAL' : 'UNKNOWN'
  signals.push({
    id: `lvs_${crypto.randomUUID()}`,
    verificationId: input.verificationId,
    signalType: 'DATA_FRESHNESS',
    status: freshnessStatus,
    score: days <= 30 ? 100 : days <= 90 ? 70 : 40,
    evidence: `Lead first seen ~${days} day(s) ago.`,
    provider: 'lead_record',
    checkedAt: now,
    expiresAt: input.expiresAt,
    metadata: { daysSinceFirstSeen: days, firstSeenAt: firstSeen, lastSeenAt: input.lead.updatedAt },
  })

  return signals
}

function buildAddressSignal(
  verificationId: string,
  lead: Lead,
  now: string,
  expiresAt: string | null,
): LeadVerificationSignal {
  const parts = [lead.address, lead.city, lead.state, lead.country, lead.postalCode].filter(Boolean)
  if (parts.length === 0) {
    return {
      id: `lvs_${crypto.randomUUID()}`,
      verificationId,
      signalType: 'ADDRESS',
      status: 'NOT_CHECKED',
      score: null,
      evidence: 'No address fields provided — not treated as failure.',
      provider: 'lead_record',
      checkedAt: now,
      expiresAt,
      metadata: { addressStatus: 'UNKNOWN' },
    }
  }
  if (lead.city && lead.country) {
    return {
      id: `lvs_${crypto.randomUUID()}`,
      verificationId,
      signalType: 'ADDRESS',
      status: lead.address || lead.postalCode ? 'PASS' : 'PARTIAL',
      score: lead.address || lead.postalCode ? 80 : 50,
      evidence: 'Address fields normalized for consistency check (not ownership proof).',
      provider: 'lead_record',
      checkedAt: now,
      expiresAt,
      metadata: {
        addressStatus: lead.address || lead.postalCode ? 'VALID' : 'PARTIAL',
        city: lead.city,
        state: lead.state,
        country: lead.country,
      },
    }
  }
  return {
    id: `lvs_${crypto.randomUUID()}`,
    verificationId,
    signalType: 'ADDRESS',
    status: 'PARTIAL',
    score: 30,
    evidence: 'Incomplete address — partial consistency only.',
    provider: 'lead_record',
    checkedAt: now,
    expiresAt,
    metadata: { addressStatus: 'PARTIAL' },
  }
}

function toSignalStatus(status: CheckOutcome['status']): SignalStatus {
  switch (status) {
    case 'pass':
      return 'PASS'
    case 'fail':
      return 'FAIL'
    case 'unknown':
      return 'UNKNOWN'
    case 'not_checked':
      return 'NOT_CHECKED'
    default:
      return 'UNKNOWN'
  }
}

export function signalPasses(
  signals: LeadVerificationSignal[],
  type: VerificationSignalType,
): boolean {
  return signals.some((s) => s.signalType === type && s.status === 'PASS')
}
