import type { ISODateString, UUID } from './common'

export const QUALIFICATION_STATUSES = {
  QUALIFIED: 'qualified',
  PARTIALLY_QUALIFIED: 'partially_qualified',
  UNQUALIFIED: 'unqualified',
  INSUFFICIENT_DATA: 'insufficient_data',
  REQUIRES_REVIEW: 'requires_review',
} as const

export type QualificationStatus =
  (typeof QUALIFICATION_STATUSES)[keyof typeof QUALIFICATION_STATUSES]

export const QUALITY_CLASSIFICATIONS = {
  EXCELLENT: 'excellent',
  HIGH: 'high',
  MEDIUM: 'medium',
  LOW: 'low',
  VERY_LOW: 'very_low',
  NOT_SCORED: 'not_scored',
} as const

export type QualityClassification =
  (typeof QUALITY_CLASSIFICATIONS)[keyof typeof QUALITY_CLASSIFICATIONS]

export const REVIEW_DECISIONS = {
  ACCEPT: 'accept',
  REJECT: 'reject',
  NEEDS_FOLLOW_UP: 'needs_follow_up',
  NOT_RELEVANT: 'not_relevant',
  GOOD_LEAD: 'good_lead',
  BAD_LEAD: 'bad_lead',
} as const

export type ReviewDecision = (typeof REVIEW_DECISIONS)[keyof typeof REVIEW_DECISIONS]

export interface ScoreBreakdown {
  verification: { earned: number; max: number }
  relevance: { earned: number; max: number }
  intent: { earned: number; max: number }
  dataCompleteness: { earned: number; max: number }
  source: { earned: number; max: number }
  total: number | null
}

export interface LeadQualificationResult {
  leadId: UUID
  campaignId: UUID
  targetingVersionId: UUID | null
  qualificationStatus: QualificationStatus
  relevanceScore: number | null
  intentScore: number | null
  qualityScore: number | null
  fitScore?: number | null
  riskScore?: number | null
  dataCompletenessScore?: number | null
  qualityClassification: QualityClassification
  aiClassification?: import('./qualificationEngine').AiClassification | null
  lifecycleStatus?: import('./qualificationEngine').AiQualificationLifecycle
  matchedCriteria: string[]
  unmatchedCriteria: string[]
  positiveSignals: string[]
  negativeSignals: string[]
  unknownSignals: string[]
  reasoningSummary: string
  recommendation: string
  /** null unless provider returns a reliable confidence */
  confidence: number | null
  scoreBreakdown: ScoreBreakdown | null
  componentBreakdown?: import('./qualificationEngine').QualityComponentBreakdown | null
  missingInformation?: string[]
  evidence?: string[]
  priority?: import('./qualificationEngine').LeadPriority | null
  segment?: import('./qualificationEngine').LeadSegment | null
  trustScoreSnapshot?: number | null
  provider: string
  model: string | null
  promptVersion: string
  policyVersion?: string
  createdAt: ISODateString
}

export interface LeadQualificationHistory {
  id: UUID
  leadId: UUID
  campaignId: UUID
  tenantId: UUID
  targetingVersionId: UUID | null
  provider: string
  model: string | null
  promptVersion: string
  qualificationStatus: QualificationStatus
  relevanceScore: number | null
  intentScore: number | null
  qualityScore: number | null
  qualityClassification: QualityClassification
  matchedCriteria: string[]
  unmatchedCriteria: string[]
  positiveSignals: string[]
  negativeSignals: string[]
  unknownSignals: string[]
  reasoningSummary: string
  recommendation: string
  confidence: number | null
  scoreBreakdown: ScoreBreakdown | null
  createdAt: ISODateString
}

export interface LeadReview {
  id: UUID
  tenantId: UUID
  leadId: UUID
  reviewerId: UUID
  decision: ReviewDecision
  note: string
  createdAt: ISODateString
  updatedAt: ISODateString
}

export interface QualifyLeadInput {
  leadId: string
  profileHint?: 'auto' | 'force'
}

export const QUALIFICATION_PROMPT_VERSION = 'lead-qualification-v2'
