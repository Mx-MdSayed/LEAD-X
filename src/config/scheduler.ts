/**
 * Scheduler / daily generation configuration — Admin-editable foundation.
 * Never hard-code commercial values or claim guaranteed daily lead counts.
 * Prompt 07 base + Prompt 13 automation defaults.
 */

export const schedulerAdminConfig = {
  defaultTimezone: 'Asia/Kolkata',
  defaultPreferredRunTime: '09:00',
  defaultPreferredHour: 9,
  defaultPreferredMinute: 0,
  defaultFrequency: 'daily' as const,
  defaultMaxRetries: 3,
  defaultDailyLeadLimit: 50,
  /** Target (not a guarantee). */
  defaultDailyLeadTarget: 10,
  /** Hard upper bound for a single run (still subject to plan/credits). */
  defaultMaxDailyLeads: 20,
  defaultMinimumQualityScore: 55,
  defaultMinimumTrustScore: 50,
  defaultRequireVerification: true,
  defaultDeliveryMode: 'AUTO_DELIVER' as const,
  defaultQualityMode: 'QUALITY_FIRST' as const,
  defaultNotificationEnabled: true,
  /** Tenant-wide daily delivery capacity default (plan may override). */
  tenantDailyCapacityDefault: 50,
  /** After recovery, optionally run once for a missed window (never multi-day backfill). */
  catchUpMissedRunDefault: true,
  /** Soft warning threshold as fraction of remaining credits */
  lowCreditThresholdRatio: 0.2,
  /** Consecutive zero-new-lead runs before WARNING health */
  zeroResultWarningThreshold: 3,
  /** Consecutive failures before ERROR health */
  failureErrorThreshold: 3,
  workerPollIntervalMs: 60_000,
  maxConcurrentJobs: 3,
  jobTimeoutMs: 10 * 60 * 1000,
  maxRetries: 2,
  retryBackoffMs: [30_000, 120_000] as const,
  lockTtlMs: 5 * 60 * 1000,
  allowRepeatedLeadsDefault: false,
  locationExpansionModeDefault: 'strict' as const,
  /** Estimated credits reserved per scheduled discovery run (deferred billing) */
  estimatedCreditsPerRun: 5,
  retryableErrorCodes: [
    'provider_timeout',
    'provider_unavailable',
    'rate_limited',
    'network_error',
  ] as string[],
  supportedTimezones: [
    'Asia/Kolkata',
    'Asia/Dhaka',
    'Asia/Dubai',
    'Asia/Singapore',
    'Europe/London',
    'America/New_York',
    'UTC',
  ] as const,
  campaignPriorityWeight: {
    high: 3,
    normal: 2,
    low: 1,
  } as const,
} as const

export type SupportedSchedulerTimezone =
  (typeof schedulerAdminConfig.supportedTimezones)[number]

export function resolveDailyLeadLimit(
  preference: 'low' | 'standard' | 'high' | 'custom',
  custom: number | null,
  override: number | null | undefined,
): number {
  if (override != null && override > 0) return override
  if (preference === 'custom' && custom != null && custom > 0) return custom
  if (preference === 'low') return 10
  if (preference === 'high') return 100
  return schedulerAdminConfig.defaultDailyLeadLimit
}
