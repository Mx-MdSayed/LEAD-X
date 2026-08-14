/**
 * Prompt 13 — Daily automation, runs, stages, exclusions, delivery modes.
 * Extends Prompt 07 scheduler without replacing it.
 */
import type { ISODateString, Timestamps, UUID } from './common'

export const AUTOMATION_FREQUENCIES = {
  DAILY: 'DAILY',
  WEEKLY: 'WEEKLY',
  MANUAL: 'MANUAL',
  CUSTOM_INTERVAL: 'CUSTOM_INTERVAL',
} as const

export type AutomationFrequency =
  (typeof AUTOMATION_FREQUENCIES)[keyof typeof AUTOMATION_FREQUENCIES]

export const AUTOMATION_DELIVERY_MODES = {
  AUTO_DELIVER: 'AUTO_DELIVER',
  REVIEW_FIRST: 'REVIEW_FIRST',
} as const

export type AutomationDeliveryMode =
  (typeof AUTOMATION_DELIVERY_MODES)[keyof typeof AUTOMATION_DELIVERY_MODES]

export const QUALITY_MODES = {
  QUALITY_FIRST: 'QUALITY_FIRST',
  BALANCED: 'BALANCED',
  VOLUME_FIRST: 'VOLUME_FIRST',
} as const

export type QualityMode = (typeof QUALITY_MODES)[keyof typeof QUALITY_MODES]

export const AUTOMATION_RUN_STATUSES = {
  QUEUED: 'QUEUED',
  RUNNING: 'RUNNING',
  COMPLETED: 'COMPLETED',
  PARTIAL: 'PARTIAL',
  FAILED: 'FAILED',
  CANCELLED: 'CANCELLED',
  SKIPPED: 'SKIPPED',
  MISSED: 'MISSED',
} as const

export type AutomationRunStatus =
  (typeof AUTOMATION_RUN_STATUSES)[keyof typeof AUTOMATION_RUN_STATUSES]

export const AUTOMATION_STAGES = {
  DISCOVERY: 'DISCOVERY',
  NORMALIZATION: 'NORMALIZATION',
  DEDUPLICATION: 'DEDUPLICATION',
  VERIFICATION: 'VERIFICATION',
  QUALIFICATION: 'QUALIFICATION',
  DELIVERY: 'DELIVERY',
  NOTIFICATION: 'NOTIFICATION',
} as const

export type AutomationStage = (typeof AUTOMATION_STAGES)[keyof typeof AUTOMATION_STAGES]

export const STAGE_STATUSES = {
  PENDING: 'PENDING',
  RUNNING: 'RUNNING',
  COMPLETED: 'COMPLETED',
  PARTIAL: 'PARTIAL',
  FAILED: 'FAILED',
  SKIPPED: 'SKIPPED',
} as const

export type StageStatus = (typeof STAGE_STATUSES)[keyof typeof STAGE_STATUSES]

export const EXCLUSION_TYPES = {
  LEAD: 'LEAD',
  DOMAIN: 'DOMAIN',
  PHONE: 'PHONE',
  EMAIL: 'EMAIL',
  KEYWORD: 'KEYWORD',
} as const

export type ExclusionType = (typeof EXCLUSION_TYPES)[keyof typeof EXCLUSION_TYPES]

export const AUTOMATION_DELIVERY_STATUSES = {
  PENDING: 'PENDING',
  DELIVERED: 'DELIVERED',
  REJECTED: 'REJECTED',
  FAILED: 'FAILED',
  REVIEW: 'REVIEW',
} as const

export type AutomationDeliveryStatus =
  (typeof AUTOMATION_DELIVERY_STATUSES)[keyof typeof AUTOMATION_DELIVERY_STATUSES]

/** campaign_automation_settings */
export interface CampaignAutomationSettings extends Timestamps {
  id: UUID
  campaignId: UUID
  tenantId: UUID
  enabled: boolean
  frequency: AutomationFrequency
  preferredTime: string
  timezone: string
  dailyLeadTarget: number
  maxDailyLeads: number
  minimumQualityScore: number
  minimumTrustScore: number
  requireVerification: boolean
  deliveryMode: AutomationDeliveryMode
  qualityMode: QualityMode
  notificationEnabled: boolean
  emailDigestEnabled: boolean
  catchUpMissedRun: boolean
}

/** campaign_schedules (Prompt 13 view — mirrors campaign schedule fields) */
export interface CampaignScheduleRecord extends Timestamps {
  id: UUID
  campaignId: UUID
  tenantId: UUID
  frequency: AutomationFrequency
  timezone: string
  nextRunAt: ISODateString | null
  lastRunAt: ISODateString | null
  lastRunStatus: AutomationRunStatus | null
  enabled: boolean
}

/** automation_runs */
export interface AutomationRun {
  id: UUID
  tenantId: UUID
  businessId: UUID
  campaignId: UUID
  scheduleId: UUID | null
  /** campaignId + localDate + scheduleId — uniqueness */
  automationRunKey: string
  runDate: string
  status: AutomationRunStatus
  requestedLeads: number
  discoveredLeads: number
  duplicateLeads: number
  verifiedLeads: number
  qualifiedLeads: number
  deliveredLeads: number
  failedLeads: number
  startedAt: ISODateString | null
  completedAt: ISODateString | null
  errorMessage: string | null
  scheduleJobId: UUID | null
  triggeredBy: 'scheduler' | 'manual'
  createdAt: ISODateString
}

/** automation_run_stages */
export interface AutomationRunStage {
  id: UUID
  automationRunId: UUID
  stage: AutomationStage
  status: StageStatus
  startedAt: ISODateString | null
  completedAt: ISODateString | null
  inputCount: number
  outputCount: number
  errorCount: number
  errorMessage: string | null
}

/** campaign_exclusions */
export interface CampaignExclusion {
  id: UUID
  campaignId: UUID
  tenantId: UUID
  type: ExclusionType
  value: string
  reason: string
  createdAt: ISODateString
  createdBy: UUID
}

export interface OwnerAutomationOverview {
  activeCampaigns: number
  runningJobs: number
  completedToday: number
  failedToday: number
  partialToday: number
  providerErrors: number
  averageRunTimeMs: number | null
  leadsGeneratedToday: number
  leadsDeliveredToday: number
  campaigns: Array<{
    campaignId: string
    name: string
    lastRunAt: string | null
    nextRunAt: string | null
    successRate: number | null
    averageLeadsPerRun: number | null
    averageQuality: number | null
    verificationRate: number | null
    deliveryRate: number | null
  }>
}

export function buildAutomationRunKey(
  campaignId: string,
  localDate: string,
  scheduleId: string,
): string {
  return `${campaignId}|${localDate}|${scheduleId}`
}
