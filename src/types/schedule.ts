import type { ISODateString, UUID } from './common'

export const SCHEDULE_JOB_STATUSES = {
  QUEUED: 'queued',
  RUNNING: 'running',
  COMPLETED: 'completed',
  PARTIAL: 'partial',
  SKIPPED: 'skipped',
  FAILED: 'failed',
  CANCELLED: 'cancelled',
} as const

export type ScheduleJobStatus =
  (typeof SCHEDULE_JOB_STATUSES)[keyof typeof SCHEDULE_JOB_STATUSES]

export const SKIP_REASONS = {
  PLAN_LIMIT_REACHED: 'PLAN_LIMIT_REACHED',
  INSUFFICIENT_CREDITS: 'INSUFFICIENT_CREDITS',
  CAMPAIGN_PAUSED: 'CAMPAIGN_PAUSED',
  CAMPAIGN_DRAFT: 'CAMPAIGN_DRAFT',
  CAMPAIGN_ARCHIVED: 'CAMPAIGN_ARCHIVED',
  BUSINESS_INACTIVE: 'BUSINESS_INACTIVE',
  SUBSCRIPTION_INACTIVE: 'SUBSCRIPTION_INACTIVE',
  SCHEDULE_DISABLED: 'SCHEDULE_DISABLED',
  DUPLICATE_JOB: 'DUPLICATE_JOB',
  JOB_IN_PROGRESS: 'JOB_IN_PROGRESS',
  MONTHLY_LIMIT_REACHED: 'MONTHLY_LIMIT_REACHED',
  DAILY_LIMIT_REACHED: 'DAILY_LIMIT_REACHED',
} as const

export type SkipReason = (typeof SKIP_REASONS)[keyof typeof SKIP_REASONS]

export const CAMPAIGN_HEALTH = {
  HEALTHY: 'healthy',
  WARNING: 'warning',
  PAUSED: 'paused',
  LIMIT_REACHED: 'limit_reached',
  ERROR: 'error',
} as const

export type CampaignHealth = (typeof CAMPAIGN_HEALTH)[keyof typeof CAMPAIGN_HEALTH]

export const LOCATION_EXPANSION_MODES = {
  STRICT: 'strict',
  REGION: 'region',
  CUSTOM: 'custom',
} as const

export type LocationExpansionMode =
  (typeof LOCATION_EXPANSION_MODES)[keyof typeof LOCATION_EXPANSION_MODES]

export const DISCOVERY_STRATEGIES = {
  ROTATE_KEYWORDS: 'rotate_keywords',
  ROTATE_LOCATIONS: 'rotate_locations',
  ROTATE_BUSINESS_TYPES: 'rotate_business_types',
  PROVIDER_DIVERSIFICATION: 'provider_diversification',
} as const

export type DiscoveryStrategy =
  (typeof DISCOVERY_STRATEGIES)[keyof typeof DISCOVERY_STRATEGIES]

/** IANA timezone — never store only "IST" */
export type IanaTimezone = string

export interface CampaignScheduleConfig {
  scheduleEnabled: boolean
  timezone: IanaTimezone
  preferredRunTime: string // HH:mm
  daysOfWeek: number[] // 0=Sun … 6=Sat; empty = all for daily
  nextRunAt: ISODateString | null
  lastRunAt: ISODateString | null
  consecutiveFailures: number
  allowRepeatedLeads: boolean
  locationExpansionMode: LocationExpansionMode
  dailyLeadLimit: number | null
  maxRetries: number
}

export interface CampaignScheduleJob {
  id: UUID
  tenantId: UUID
  businessId: UUID
  campaignId: UUID
  targetingVersionId: UUID | null
  scheduledFor: ISODateString
  startedAt: ISODateString | null
  completedAt: ISODateString | null
  status: ScheduleJobStatus
  discoveryJobId: UUID | null
  resultCount: number
  duplicates: number
  newLeads: number
  verified: number
  qualified: number
  rejected: number
  creditsUsed: number
  averageQualityScore: number | null
  skipReason: SkipReason | null
  errorMessage: string | null
  retryCount: number
  triggeredBy: 'scheduler' | 'manual'
  createdAt: ISODateString
  updatedAt: ISODateString
}

export interface CampaignDailyStats {
  id: UUID
  tenantId: UUID
  businessId: UUID
  campaignId: UUID
  /** YYYY-MM-DD in campaign timezone */
  date: string
  discovered: number
  duplicates: number
  newLeads: number
  verified: number
  qualified: number
  rejected: number
  creditsUsed: number
  averageQualityScore: number | null
  createdAt: ISODateString
  updatedAt: ISODateString
}

export interface CampaignRunSummary {
  scheduleJobId: UUID
  campaignId: UUID
  scheduledFor: ISODateString
  startedAt: ISODateString | null
  completedAt: ISODateString | null
  status: ScheduleJobStatus
  recordsFound: number
  duplicates: number
  newLeads: number
  verified: number
  qualified: number
  rejected: number
  creditsUsed: number
  skipReason: SkipReason | null
  errorMessage: string | null
  message: string
}

export interface CampaignAnalyticsSummary {
  totalDiscovered: number
  totalNew: number
  totalDuplicates: number
  totalVerified: number
  totalQualified: number
  totalRejected: number
  averageQualityScore: number | null
  creditsUsed: number
  health: CampaignHealth
  nextRunAt: ISODateString | null
  lastRunAt: ISODateString | null
  consecutiveFailures: number
  zeroResultSuggestion: string | null
}

export interface UpdateScheduleInput {
  scheduleEnabled?: boolean
  timezone?: IanaTimezone
  preferredRunTime?: string
  daysOfWeek?: number[]
  discoveryFrequency?: 'manual' | 'daily' | 'weekly' | 'custom'
  dailyLeadLimit?: number | null
  allowRepeatedLeads?: boolean
  locationExpansionMode?: LocationExpansionMode
}

export const DEFAULT_TIMEZONE = 'Asia/Kolkata'
export const DEFAULT_PREFERRED_RUN_TIME = '09:00'
