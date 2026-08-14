import type { QualityClassification, QualificationStatus } from '@/types'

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

export interface QualityClassificationThresholds {
  excellentMin: number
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

export const DEFAULT_CLASSIFICATION_THRESHOLDS: QualityClassificationThresholds = {
  excellentMin: 90,
  highMin: 75,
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
}

export interface QualificationAdminConfig {
  weights: QualityScoreWeights
  thresholds: QualityClassificationThresholds
  sourceQuality: SourceQualityConfig
  batchLimit: number
  estimatedCreditsPerLead: number
  promptVersion: string
  defaultModelLabel: string
}

export const qualificationAdminConfig: QualificationAdminConfig = {
  weights: { ...DEFAULT_QUALITY_WEIGHTS },
  thresholds: { ...DEFAULT_CLASSIFICATION_THRESHOLDS },
  sourceQuality: { ...SOURCE_QUALITY_SCORES },
  batchLimit: 25,
  estimatedCreditsPerLead: 1,
  promptVersion: 'lead-qualification-v1',
  defaultModelLabel: 'mock-qualification-v1',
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
