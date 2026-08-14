/**
 * Prompt 11 — Trust, signals, policies, reviews, delivery gates.
 * Extends Prompt 05 verification without replacing it.
 */
import type { ISODateString, Timestamps, UUID } from './common'
import type { LeadVerificationStatus } from './lead'
import type { VerificationCheckType, VerificationJobStatus } from './verification'

/** Configurable verification signal types (Prompt 11) */
export const VERIFICATION_SIGNAL_TYPES = {
  BUSINESS_IDENTITY: 'BUSINESS_IDENTITY',
  WEBSITE: 'WEBSITE',
  PHONE_FORMAT: 'PHONE_FORMAT',
  PHONE_REACHABILITY: 'PHONE_REACHABILITY',
  EMAIL_FORMAT: 'EMAIL_FORMAT',
  EMAIL_REACHABILITY: 'EMAIL_DELIVERABILITY',
  EMAIL_DELIVERABILITY: 'EMAIL_DELIVERABILITY',
  ADDRESS: 'ADDRESS',
  LOCATION: 'LOCATION',
  BUSINESS_CATEGORY: 'BUSINESS_CATEGORY',
  SOURCE_RELIABILITY: 'SOURCE_RELIABILITY',
  DATA_FRESHNESS: 'DATA_FRESHNESS',
  DUPLICATE_RISK: 'DUPLICATE_RISK',
} as const

export type VerificationSignalType =
  (typeof VERIFICATION_SIGNAL_TYPES)[keyof typeof VERIFICATION_SIGNAL_TYPES]

export const SIGNAL_STATUSES = {
  PASS: 'PASS',
  FAIL: 'FAIL',
  PARTIAL: 'PARTIAL',
  UNKNOWN: 'UNKNOWN',
  NOT_CHECKED: 'NOT_CHECKED',
} as const

export type SignalStatus = (typeof SIGNAL_STATUSES)[keyof typeof SIGNAL_STATUSES]

export const SIGNAL_COST_MODES = {
  FREE: 'FREE',
  CREDIT_BASED: 'CREDIT_BASED',
} as const

export type SignalCostMode = (typeof SIGNAL_COST_MODES)[keyof typeof SIGNAL_COST_MODES]

export const WEBSITE_CHECK_STATUSES = {
  VALID: 'VALID',
  INVALID: 'INVALID',
  UNREACHABLE: 'UNREACHABLE',
  UNKNOWN: 'UNKNOWN',
} as const

export type WebsiteCheckStatus =
  (typeof WEBSITE_CHECK_STATUSES)[keyof typeof WEBSITE_CHECK_STATUSES]

export const ADDRESS_CHECK_STATUSES = {
  VALID: 'VALID',
  PARTIAL: 'PARTIAL',
  INVALID: 'INVALID',
  UNKNOWN: 'UNKNOWN',
} as const

export type AddressCheckStatus =
  (typeof ADDRESS_CHECK_STATUSES)[keyof typeof ADDRESS_CHECK_STATUSES]

export const LOCATION_MATCH_STATUSES = {
  MATCH: 'MATCH',
  MISMATCH: 'MISMATCH',
  PARTIAL: 'PARTIAL',
  UNKNOWN: 'UNKNOWN',
} as const

export type LocationMatchStatus =
  (typeof LOCATION_MATCH_STATUSES)[keyof typeof LOCATION_MATCH_STATUSES]

export const DATA_FRESHNESS_STATUSES = {
  FRESH: 'FRESH',
  RECENT: 'RECENT',
  STALE: 'STALE',
  UNKNOWN: 'UNKNOWN',
} as const

export type DataFreshnessStatus =
  (typeof DATA_FRESHNESS_STATUSES)[keyof typeof DATA_FRESHNESS_STATUSES]

export const DUPLICATE_RISK_LEVELS = {
  LOW: 'LOW',
  MEDIUM: 'MEDIUM',
  HIGH: 'HIGH',
} as const

export type DuplicateRiskLevel =
  (typeof DUPLICATE_RISK_LEVELS)[keyof typeof DUPLICATE_RISK_LEVELS]

export const DELIVERY_POLICIES = {
  ONLY_VERIFIED: 'ONLY_VERIFIED',
  VERIFIED_OR_PARTIAL: 'VERIFIED_OR_PARTIAL',
  ALL_DISCOVERED: 'ALL_DISCOVERED',
} as const

export type DeliveryPolicyMode =
  (typeof DELIVERY_POLICIES)[keyof typeof DELIVERY_POLICIES]

export const VERIFICATION_REVIEW_DECISIONS = {
  APPROVED: 'APPROVED',
  REJECTED: 'REJECTED',
  NEEDS_REVIEW: 'NEEDS_REVIEW',
} as const

export type VerificationReviewDecision =
  (typeof VERIFICATION_REVIEW_DECISIONS)[keyof typeof VERIFICATION_REVIEW_DECISIONS]

export const VERIFICATION_HISTORY_EVENTS = {
  STARTED: 'Started',
  SIGNAL_CHECKED: 'Signal Checked',
  SCORE_CHANGED: 'Score Changed',
  COMPLETED: 'Completed',
  EXPIRED: 'Expired',
  REVERIFIED: 'Reverified',
  REVIEWED: 'Reviewed',
  OVERRIDE: 'Manual Override',
} as const

export type VerificationHistoryEvent =
  (typeof VERIFICATION_HISTORY_EVENTS)[keyof typeof VERIFICATION_HISTORY_EVENTS]

/** lead_verifications — one attempt / record */
export interface LeadVerificationRecord extends Timestamps {
  id: UUID
  tenantId: UUID
  businessId: UUID
  leadId: UUID
  campaignId: UUID | null
  status: LeadVerificationStatus
  /** Verification/data confidence 0–100 — not conversion probability */
  verificationScore: number | null
  /** Trust score snapshot 0–100 — data reliability, not lead quality */
  trustScore: number | null
  startedAt: ISODateString | null
  completedAt: ISODateString | null
  expiresAt: ISODateString | null
  failureReason: string | null
  jobId: UUID | null
  profileId: string | null
}

/** lead_verification_signals */
export interface LeadVerificationSignal {
  id: UUID
  verificationId: UUID
  signalType: VerificationSignalType
  status: SignalStatus
  score: number | null
  evidence: string
  provider: string
  checkedAt: ISODateString
  expiresAt: ISODateString | null
  metadata: Record<string, unknown> | null
}

export interface TrustScoreWeights {
  identity: number
  contact: number
  website: number
  location: number
  sourceReliability: number
  freshness: number
  /** Subtracted when high duplicate risk */
  duplicateRiskPenalty: number
}

export interface TrustScoreBreakdown {
  identity: number | null
  contact: number | null
  website: number | null
  location: number | null
  freshness: number | null
  sourceReliability: number | null
  duplicateRisk: DuplicateRiskLevel
  total: number | null
}

/** verification_policies */
export interface VerificationPolicy extends Timestamps {
  id: UUID
  tenantId: UUID
  businessId: UUID | null
  campaignId: UUID | null
  name: string
  minimumScore: number
  requiredSignals: VerificationSignalType[]
  optionalSignals: VerificationSignalType[]
  deliveryPolicy: DeliveryPolicyMode
}

/** lead_reviews for verification (separate from qualification reviews) */
export interface LeadVerificationReview {
  id: UUID
  tenantId: UUID
  businessId: UUID
  campaignId: UUID | null
  leadId: UUID
  userId: UUID
  decision: VerificationReviewDecision
  notes: string
  createdAt: ISODateString
}

/** Auditable override — does not mutate underlying signals */
export interface LeadVerificationOverride {
  id: UUID
  tenantId: UUID
  leadId: UUID
  verificationId: UUID | null
  userId: UUID
  reason: string
  previousStatus: LeadVerificationStatus
  overrideStatus: LeadVerificationStatus
  createdAt: ISODateString
}

/** Batch verification_jobs (multi-lead) */
export interface VerificationBatchJob {
  id: UUID
  tenantId: UUID
  businessId: UUID | null
  campaignId: UUID | null
  requestedCount: number
  processedCount: number
  verifiedCount: number
  partiallyVerifiedCount: number
  failedCount: number
  status: VerificationJobStatus
  startedAt: ISODateString | null
  completedAt: ISODateString | null
  createdAt: ISODateString
  requestedBy: UUID
  leadIds: UUID[]
  jobIds: UUID[]
  errorMessage: string | null
}

export interface CampaignDataQualityReport {
  campaignId: UUID
  totalDiscovered: number
  verified: number
  partiallyVerified: number
  unverifiable: number
  failed: number
  expired: number
  pending: number
  duplicateRiskHigh: number
  missingContact: number
  missingWebsite: number
  averageTrustScore: number | null
  averageQualityScore: number | null
}

export interface DeliveryPolicyEvaluation {
  allowed: boolean
  policy: DeliveryPolicyMode
  reason: string
  verificationStatus: LeadVerificationStatus
}

/** Map legacy Prompt 05 check types → Prompt 11 signals where applicable */
export function checkTypeToSignalType(
  check: VerificationCheckType,
): VerificationSignalType | null {
  switch (check) {
    case 'business_identity':
      return 'BUSINESS_IDENTITY'
    case 'website':
      return 'WEBSITE'
    case 'email':
      return 'EMAIL_FORMAT'
    case 'phone':
      return 'PHONE_FORMAT'
    case 'location':
      return 'LOCATION'
    case 'industry':
    case 'business_type':
      return 'BUSINESS_CATEGORY'
    case 'source':
      return 'SOURCE_RELIABILITY'
    case 'duplicate':
      return 'DUPLICATE_RISK'
    default:
      return null
  }
}
