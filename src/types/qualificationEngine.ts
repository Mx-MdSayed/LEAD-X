/**
 * Prompt 12 — AI qualification engine types (extends Prompt 06).
 */
import type { ISODateString, Timestamps, UUID } from './common'
import type { QualityClassification, QualificationStatus } from './qualification'

/** Lifecycle status for a qualification attempt/record */
export const AI_QUALIFICATION_LIFECYCLE = {
  PENDING: 'PENDING',
  QUEUED: 'QUEUED',
  PROCESSING: 'PROCESSING',
  COMPLETED: 'COMPLETED',
  FAILED: 'FAILED',
  REQUIRES_REVIEW: 'REQUIRES_REVIEW',
  EXPIRED: 'EXPIRED',
  STALE: 'STALE',
  REQUIRES_REQUALIFICATION: 'REQUIRES_REQUALIFICATION',
} as const

export type AiQualificationLifecycle =
  (typeof AI_QUALIFICATION_LIFECYCLE)[keyof typeof AI_QUALIFICATION_LIFECYCLE]

export const AI_CLASSIFICATIONS = {
  HIGH: 'HIGH',
  MEDIUM: 'MEDIUM',
  LOW: 'LOW',
  REVIEW: 'REVIEW',
} as const

export type AiClassification = (typeof AI_CLASSIFICATIONS)[keyof typeof AI_CLASSIFICATIONS]

export const QUALITY_FACTORS = {
  RELEVANCE: 'RELEVANCE',
  BUSINESS_FIT: 'BUSINESS_FIT',
  LOCATION_FIT: 'LOCATION_FIT',
  OFFERING_FIT: 'OFFERING_FIT',
  CONTACT_COMPLETENESS: 'CONTACT_COMPLETENESS',
  DATA_FRESHNESS: 'DATA_FRESHNESS',
  VERIFICATION_CONFIDENCE: 'VERIFICATION_CONFIDENCE',
  INTENT_SIGNAL: 'INTENT_SIGNAL',
  DUPLICATE_RISK: 'DUPLICATE_RISK',
  CAMPAIGN_MATCH: 'CAMPAIGN_MATCH',
} as const

export type QualityFactor = (typeof QUALITY_FACTORS)[keyof typeof QUALITY_FACTORS]

export const LEAD_PRIORITIES = {
  URGENT: 'URGENT',
  HIGH: 'HIGH',
  MEDIUM: 'MEDIUM',
  LOW: 'LOW',
  REVIEW: 'REVIEW',
} as const

export type LeadPriority = (typeof LEAD_PRIORITIES)[keyof typeof LEAD_PRIORITIES]

export const LEAD_SEGMENTS = {
  HIGH_PRIORITY: 'HIGH_PRIORITY',
  GOOD_MATCH: 'GOOD_MATCH',
  NEEDS_REVIEW: 'NEEDS_REVIEW',
  LOW_MATCH: 'LOW_MATCH',
  INSUFFICIENT_DATA: 'INSUFFICIENT_DATA',
} as const

export type LeadSegment = (typeof LEAD_SEGMENTS)[keyof typeof LEAD_SEGMENTS]

export const QUALIFICATION_STRICTNESS = {
  STRICT: 'STRICT',
  BALANCED: 'BALANCED',
  BROAD: 'BROAD',
} as const

export type QualificationStrictness =
  (typeof QUALIFICATION_STRICTNESS)[keyof typeof QUALIFICATION_STRICTNESS]

export const AI_TASK_TYPES = {
  LEAD_QUALIFICATION: 'LEAD_QUALIFICATION',
  LEAD_CLASSIFICATION: 'LEAD_CLASSIFICATION',
  LEAD_EXPLANATION: 'LEAD_EXPLANATION',
  TARGETING_ASSISTANCE: 'TARGETING_ASSISTANCE',
  INTENT_ANALYSIS: 'INTENT_ANALYSIS',
  DUPLICATE_ANALYSIS: 'DUPLICATE_ANALYSIS',
  LEAD_SUMMARY: 'LEAD_SUMMARY',
} as const

export type AiTaskType = (typeof AI_TASK_TYPES)[keyof typeof AI_TASK_TYPES]

export const AI_JOB_STATUSES = {
  QUEUED: 'queued',
  RUNNING: 'running',
  COMPLETED: 'completed',
  PARTIAL: 'partial',
  FAILED: 'failed',
  CANCELLED: 'cancelled',
} as const

export type AiJobStatus = (typeof AI_JOB_STATUSES)[keyof typeof AI_JOB_STATUSES]

/** lead_qualifications — campaign-specific record */
export interface LeadQualificationRecord extends Timestamps {
  id: UUID
  tenantId: UUID
  businessId: UUID
  campaignId: UUID
  leadId: UUID
  modelProvider: string
  modelName: string
  qualificationScore: number | null
  intentScore: number | null
  relevanceScore: number | null
  fitScore: number | null
  dataCompletenessScore: number | null
  riskScore: number | null
  confidenceScore: number | null
  classification: AiClassification | null
  qualityClassification: QualityClassification
  qualificationStatus: QualificationStatus
  lifecycleStatus: AiQualificationLifecycle
  reasoning: string
  evidence: string[]
  missingInformation: string[]
  targetingVersionId: UUID | null
  promptVersion: string
  policyVersion: string
  priority: LeadPriority | null
  segment: LeadSegment | null
  trustScoreSnapshot: number | null
}

/** qualification_weights */
export interface QualificationWeight extends Timestamps {
  id: UUID
  tenantId: UUID
  campaignId: UUID | null
  factor: QualityFactor
  weight: number
  active: boolean
}

/** qualification_policies */
export interface QualificationPolicy extends Timestamps {
  id: UUID
  tenantId: UUID
  campaignId: UUID | null
  businessId: UUID | null
  name: string
  minimumTrustScore: number
  minimumQualityScore: number
  allowedClassifications: AiClassification[]
  requireVerification: boolean
  requireContact: boolean
  requireLocationMatch: boolean
  strictness: QualificationStrictness
}

/** ai_model_configs — no credentials */
export interface AiModelConfig extends Timestamps {
  id: UUID
  provider: string
  modelName: string
  purpose: AiTaskType | string
  active: boolean
  maxTokens: number
  temperature: number
  costPerUnit: number
  creditCost: number
  configuration: Record<string, unknown>
  /** Never store API secrets here */
  hasSecret: boolean
}

/** ai_usage_records */
export interface AiUsageRecord {
  id: UUID
  tenantId: UUID
  businessId: UUID | null
  campaignId: UUID | null
  leadId: UUID | null
  provider: string
  model: string
  task: AiTaskType
  inputUnits: number
  outputUnits: number
  creditsUsed: number
  estimatedCost: number
  createdAt: ISODateString
}

/** ai_qualification_jobs */
export interface AiQualificationJob {
  id: UUID
  tenantId: UUID
  businessId: UUID | null
  campaignId: UUID | null
  requestedCount: number
  processedCount: number
  qualifiedCount: number
  failedCount: number
  status: AiJobStatus
  startedAt: ISODateString | null
  completedAt: ISODateString | null
  createdAt: ISODateString
  requestedBy: UUID
  leadIds: UUID[]
  errorMessage: string | null
}

/** lead_quality_history */
export interface LeadQualityHistoryEntry {
  id: UUID
  tenantId: UUID
  leadId: UUID
  campaignId: UUID
  oldScore: number | null
  newScore: number | null
  reason: string
  model: string | null
  policyVersion: string | null
  createdAt: ISODateString
}

/** Structured AI output schema (Prompt 12) */
export interface StructuredQualificationOutput {
  qualificationScore: number
  relevanceScore: number
  fitScore: number
  intentScore: number
  riskScore: number
  confidenceScore: number
  classification: AiClassification
  reasons: string[]
  evidence: string[]
  missingInformation: string[]
}

export interface QualityComponentBreakdown {
  relevance: number | null
  businessFit: number | null
  locationFit: number | null
  offeringFit: number | null
  verification: number | null
  dataCompleteness: number | null
  intentSignals: number | null
  freshness: number | null
  risk: number | null
  campaignMatch: number | null
  total: number | null
}

export interface AiProviderHealthStats {
  provider: string
  successCount: number
  failureCount: number
  rateLimitHits: number
  totalLatencyMs: number
  estimatedCost: number
  lastError: string | null
  updatedAt: ISODateString
}

export interface TenantAiUsageSummary {
  periodStart: ISODateString
  periodEnd: ISODateString
  qualificationsUsed: number
  qualificationsLimit: number | null
  aiCreditsUsed: number
  aiCreditsRemaining: number | null
  unlimited: boolean
}

export interface OwnerAiAnalytics {
  totalJobs: number
  totalRequests: number
  successful: number
  failed: number
  creditsConsumed: number
  estimatedCost: number
  byProvider: Array<{ provider: string; requests: number; failures: number }>
  byModel: Array<{ model: string; requests: number }>
}
