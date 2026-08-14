import type {
  QualityClassification,
  QualificationStatus,
  QualityFactor,
  AiClassification,
  QualificationStrictness,
  LeadPriority,
  LeadSegment,
} from '@/types'

/**
 * Lead quality scoring configuration — Admin-editable foundation.
 * Never hard-code weights in UI components.
 */
export interface QualityScoreWeights {
  verification: number
  relevance: number
  intent: number
  dataCompleteness: number
  source: number
}

/** Prompt 12 factor weights (sum ≈ 100, normalized if needed) */
export interface QualificationFactorWeights {
  RELEVANCE: number
  BUSINESS_FIT: number
  LOCATION_FIT: number
  OFFERING_FIT: number
  CONTACT_COMPLETENESS: number
  DATA_FRESHNESS: number
  VERIFICATION_CONFIDENCE: number
  INTENT_SIGNAL: number
  DUPLICATE_RISK: number
  CAMPAIGN_MATCH: number
}

export interface QualityClassificationThresholds {
  excellentMin: number
  highMin: number
  mediumMin: number
  lowMin: number
}

export interface AiClassificationThresholds {
  highMin: number
  mediumMin: number
  lowMin: number
}

export interface SourceQualityConfig {
  [provider: string]: number
}

export const DEFAULT_QUALITY_WEIGHTS: QualityScoreWeights = {
  verification: 25,
  relevance: 35,
  intent: 15,
  dataCompleteness: 15,
  source: 10,
}

/** Prompt 12 default factor weights */
export const DEFAULT_FACTOR_WEIGHTS: QualificationFactorWeights = {
  RELEVANCE: 25,
  BUSINESS_FIT: 20,
  LOCATION_FIT: 15,
  OFFERING_FIT: 15,
  VERIFICATION_CONFIDENCE: 10,
  CONTACT_COMPLETENESS: 5,
  INTENT_SIGNAL: 5,
  DATA_FRESHNESS: 5,
  DUPLICATE_RISK: 0,
  CAMPAIGN_MATCH: 0,
}

export const DEFAULT_CLASSIFICATION_THRESHOLDS: QualityClassificationThresholds = {
  excellentMin: 90,
  highMin: 75,
  mediumMin: 60,
  lowMin: 40,
}

export const DEFAULT_AI_CLASSIFICATION_THRESHOLDS: AiClassificationThresholds = {
  highMin: 80,
  mediumMin: 60,
  lowMin: 40,
}

export const SOURCE_QUALITY_SCORES: SourceQualityConfig = {
  MOCK_PROVIDER: 0,
  mock: 0,
  MOCK_VERIFICATION_PROVIDER: 0,
  licensed_business_dataset: 90,
  verified_business_directory: 85,
  business_directory: 70,
  general_search: 50,
  user_imported: 40,
  EXTERNAL_PROVIDER: 60,
  USER_IMPORT: 40,
  CSV_IMPORT: 40,
}

export interface QualificationAdminConfig {
  weights: QualityScoreWeights
  factorWeights: QualificationFactorWeights
  thresholds: QualityClassificationThresholds
  aiClassificationThresholds: AiClassificationThresholds
  sourceQuality: SourceQualityConfig
  batchLimit: number
  estimatedCreditsPerLead: number
  promptVersion: string
  policyVersion: string
  defaultModelLabel: string
  defaultStrictness: QualificationStrictness
  maxRetries: number
  concurrency: number
  tenantRateLimitPerMinute: number
  defaultDailyAiLimit: number
  defaultMonthlyAiLimit: number
  forbiddenAttributeKeywords: string[]
}

export const qualificationAdminConfig: QualificationAdminConfig = {
  weights: { ...DEFAULT_QUALITY_WEIGHTS },
  factorWeights: { ...DEFAULT_FACTOR_WEIGHTS },
  thresholds: { ...DEFAULT_CLASSIFICATION_THRESHOLDS },
  aiClassificationThresholds: { ...DEFAULT_AI_CLASSIFICATION_THRESHOLDS },
  sourceQuality: { ...SOURCE_QUALITY_SCORES },
  batchLimit: 50,
  estimatedCreditsPerLead: 1,
  promptVersion: 'lead-qualification-v2',
  policyVersion: 'qualification-policy-v1',
  defaultModelLabel: 'mock-qualification-v2',
  defaultStrictness: 'BALANCED',
  maxRetries: 2,
  concurrency: 3,
  tenantRateLimitPerMinute: 40,
  defaultDailyAiLimit: 500,
  defaultMonthlyAiLimit: 5000,
  forbiddenAttributeKeywords: [
    'religion',
    'race',
    'ethnicity',
    'political affiliation',
    'sexual orientation',
    'health condition',
    'disability status',
  ],
}

export function classifyQualityScore(score: number | null): QualityClassification {
  if (score == null) return 'not_scored'
  const t = qualificationAdminConfig.thresholds
  if (score >= t.excellentMin) return 'excellent'
  if (score >= t.highMin) return 'high'
  if (score >= t.mediumMin) return 'medium'
  if (score >= t.lowMin) return 'low'
  return 'very_low'
}

export function classifyAiScore(score: number | null): AiClassification {
  if (score == null) return 'REVIEW'
  const t = qualificationAdminConfig.aiClassificationThresholds
  if (score >= t.highMin) return 'HIGH'
  if (score >= t.mediumMin) return 'MEDIUM'
  if (score >= t.lowMin) return 'LOW'
  return 'REVIEW'
}

export function isValidQualificationStatus(value: string): value is QualificationStatus {
  return [
    'qualified',
    'partially_qualified',
    'unqualified',
    'insufficient_data',
    'requires_review',
  ].includes(value)
}

export function clampScore(value: number | null | undefined): number | null {
  if (value == null || Number.isNaN(value)) return null
  if (value < 0 || value > 100) return null
  return Math.round(value)
}

/** Reject invalid scores — do not silently clamp out-of-range into valid */
export function assertValidScore(value: unknown, field: string): number {
  if (typeof value !== 'number' || Number.isNaN(value) || value < 0 || value > 100) {
    throw new Error(`Invalid ${field}: must be a number between 0 and 100 inclusive`)
  }
  return Math.round(value)
}

export function normalizeFactorWeights(
  weights: Partial<Record<QualityFactor, number>>,
): Record<QualityFactor, number> {
  const base = { ...DEFAULT_FACTOR_WEIGHTS, ...weights }
  const sum = Object.values(base).reduce((a, b) => a + b, 0)
  if (sum <= 0) return { ...DEFAULT_FACTOR_WEIGHTS }
  if (Math.abs(sum - 100) < 0.01) return base as Record<QualityFactor, number>
  const normalized = {} as Record<QualityFactor, number>
  for (const [k, v] of Object.entries(base)) {
    normalized[k as QualityFactor] = Math.round((v / sum) * 1000) / 10
  }
  return normalized
}

export function derivePriority(input: {
  qualityScore: number | null
  classification: AiClassification | null
  verificationStatus?: string | null
  riskScore?: number | null
}): LeadPriority {
  if (input.classification === 'REVIEW' || input.qualityScore == null) return 'REVIEW'
  if (input.verificationStatus === 'failed') return 'REVIEW'
  if ((input.riskScore ?? 0) >= 70) return 'LOW'
  if (input.qualityScore >= 90 && input.classification === 'HIGH') return 'URGENT'
  if (input.qualityScore >= 80) return 'HIGH'
  if (input.qualityScore >= 60) return 'MEDIUM'
  return 'LOW'
}

export function deriveSegment(input: {
  qualityScore: number | null
  qualificationStatus: QualificationStatus
  classification: AiClassification | null
}): LeadSegment {
  if (
    input.qualificationStatus === 'insufficient_data' ||
    input.qualityScore == null
  ) {
    return 'INSUFFICIENT_DATA'
  }
  if (
    input.qualificationStatus === 'requires_review' ||
    input.classification === 'REVIEW'
  ) {
    return 'NEEDS_REVIEW'
  }
  if (input.qualityScore >= 80) return 'HIGH_PRIORITY'
  if (input.qualityScore >= 60) return 'GOOD_MATCH'
  return 'LOW_MATCH'
}

export function strictnessAdjustments(strictness: QualificationStrictness): {
  minQualityDelta: number
  allowLow: boolean
} {
  switch (strictness) {
    case 'STRICT':
      return { minQualityDelta: 10, allowLow: false }
    case 'BROAD':
      return { minQualityDelta: -10, allowLow: true }
    default:
      return { minQualityDelta: 0, allowLow: true }
  }
}
