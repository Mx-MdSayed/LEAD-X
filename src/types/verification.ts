import type { ISODateString, Timestamps, UUID } from './common'

/** Verification layers (architecture only — no fake verification) */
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
