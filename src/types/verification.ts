import type { ISODateString, Timestamps, UUID } from './common'
import type { LeadVerificationStatus } from './lead'

/** Legacy layer constants retained for pipeline architecture */
export const VERIFICATION_LAYERS = {
  DATA_VALIDATION: 1,
  BUSINESS_EXISTENCE: 2,
  DUPLICATE_DETECTION: 3,
  LOCATION_RELEVANCE: 4,
  INDUSTRY_RELEVANCE: 5,
  AI_QUALIFICATION: 6,
  OVERALL_QUALITY: 7,
} as const

export type VerificationLayer =
  (typeof VERIFICATION_LAYERS)[keyof typeof VERIFICATION_LAYERS]

export type VerificationResultStatus = 'pass' | 'fail' | 'partial' | 'skipped' | 'pending'

export const VERIFICATION_CHECK_TYPES = {
  BUSINESS_IDENTITY: 'business_identity',
  WEBSITE: 'website',
  EMAIL: 'email',
  PHONE: 'phone',
  LOCATION: 'location',
  INDUSTRY: 'industry',
  BUSINESS_TYPE: 'business_type',
  SOURCE: 'source',
  DOMAIN: 'domain',
  DUPLICATE: 'duplicate',
} as const

export type VerificationCheckType =
  (typeof VERIFICATION_CHECK_TYPES)[keyof typeof VERIFICATION_CHECK_TYPES]

export const EVIDENCE_STATUSES = {
  PASS: 'pass',
  FAIL: 'fail',
  UNKNOWN: 'unknown',
  NOT_CHECKED: 'not_checked',
} as const

export type EvidenceStatus = (typeof EVIDENCE_STATUSES)[keyof typeof EVIDENCE_STATUSES]

export const VERIFICATION_JOB_STATUSES = {
  QUEUED: 'queued',
  RUNNING: 'running',
  COMPLETED: 'completed',
  PARTIAL: 'partial',
  FAILED: 'failed',
  CANCELLED: 'cancelled',
} as const

export type VerificationJobStatus =
  (typeof VERIFICATION_JOB_STATUSES)[keyof typeof VERIFICATION_JOB_STATUSES]

export type VerificationProfileId = 'standard' | 'strict' | 'enterprise'

export type LocationMatchResult = 'match' | 'partial_match' | 'no_match' | 'unknown'

export interface LeadVerification extends Timestamps {
  id: UUID
  leadId: UUID
  tenantId: UUID
  layer: VerificationLayer
  status: VerificationResultStatus
  score: number | null
  summary: string
  details: Record<string, unknown> | null
  provider: string | null
  verifiedAt: ISODateString | null
}

export interface ScoreReason {
  signal: string
  impact: number
  polarity: 'positive' | 'negative' | 'neutral'
  explanation: string
}

export interface LeadScore extends Timestamps {
  id: UUID
  leadId: UUID
  tenantId: UUID
  verificationScore: number | null
  relevanceScore: number | null
  intentScore: number | null
  overallQualityScore: number | null
  reasons: ScoreReason[]
  scoredAt: ISODateString
  modelVersion: string | null
}

export interface LeadVerificationJob {
  id: UUID
  tenantId: UUID
  businessId: UUID
  campaignId: UUID
  leadId: UUID
  status: VerificationJobStatus
  profileId: VerificationProfileId
  requestedBy: UUID
  startedAt: ISODateString | null
  completedAt: ISODateString | null
  checksCompleted: number
  checksPassed: number
  checksFailed: number
  checksUnknown: number
  retryCount: number
  errorMessage: string | null
  createdAt: ISODateString
  updatedAt: ISODateString
}

export interface LeadVerificationEvidence {
  id: UUID
  leadId: UUID
  tenantId: UUID
  verificationJobId: UUID
  checkType: VerificationCheckType
  status: EvidenceStatus
  evidence: string
  source: string
  sourceUrl: string | null
  checkedAt: ISODateString
  metadata: Record<string, unknown> | null
}

export interface LeadVerificationResult {
  leadId: UUID
  jobId: UUID
  status: LeadVerificationStatus
  verifiedAt: ISODateString | null
  expiresAt?: ISODateString | null
  passedChecks: VerificationCheckType[]
  failedChecks: VerificationCheckType[]
  unknownChecks: VerificationCheckType[]
  verificationProfile: VerificationProfileId
  explanation: string
  evidenceCount: number
  /** Verification Confidence Score 0–100 — null if insufficient evidence */
  confidenceScore: number | null
  /**
   * Trust Score 0–100 — data reliability/consistency (Prompt 11).
   * Distinct from confidenceScore and from Lead Quality Score.
   */
  trustScore?: number | null
  trustBreakdown?: import('./verificationTrust').TrustScoreBreakdown | null
  verificationRecordId?: UUID | null
  duplicateRisk?: import('./verificationTrust').DuplicateRiskLevel | null
  freshnessStatus?: import('./verificationTrust').DataFreshnessStatus | null
}

export interface LeadVerificationHistory {
  id: UUID
  leadId: UUID
  tenantId: UUID
  jobId: UUID
  status: LeadVerificationStatus
  score: number | null
  profile: VerificationProfileId
  explanation: string
  createdAt: ISODateString
}

export interface LeadDataFreshness {
  leadId: UUID
  tenantId: UUID
  lastDiscoveredAt: ISODateString | null
  lastVerifiedAt: ISODateString | null
  nextVerificationAt: ISODateString | null
  firstSeenAt?: ISODateString | null
  lastSeenAt?: ISODateString | null
  freshnessStatus?: import('./verificationTrust').DataFreshnessStatus | null
}

export interface VerificationEvaluation {
  status: LeadVerificationStatus
  passedChecks: VerificationCheckType[]
  failedChecks: VerificationCheckType[]
  unknownChecks: VerificationCheckType[]
  evidence: LeadVerificationEvidence[]
  explanation: string
  confidenceScore: number | null
  trustScore?: number | null
  trustBreakdown?: import('./verificationTrust').TrustScoreBreakdown | null
}

export interface VerificationWeights {
  source: number
  businessIdentity: number
  location: number
  industry: number
  website: number
  contact: number
  domainConsistency: number
  duplicateStatus: number
}

export interface VerificationProfile {
  id: VerificationProfileId
  name: string
  description: string
  requiredChecks: VerificationCheckType[]
  optionalChecks: VerificationCheckType[]
  /** Minimum passed required checks for VERIFIED */
  minPassedForVerified: number
  /** Fail verification if any of these fail */
  hardFailChecks: VerificationCheckType[]
}
