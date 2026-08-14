/**
 * Scheduler / daily generation configuration — Admin-editable foundation.
 * Never hard-code commercial values or claim guaranteed daily lead counts.
 */

export const schedulerAdminConfig = {
  defaultTimezone: 'Asia/Kolkata',
  defaultPreferredRunTime: '09:00',
  defaultMaxRetries: 3,
  defaultDailyLeadLimit: 50,
  /** Soft warning threshold as fraction of remaining credits */
  lowCreditThresholdRatio: 0.2,
  /** Consecutive zero-new-lead runs before WARNING health */
  zeroResultWarningThreshold: 3,
  /** Consecutive failures before ERROR health */
  failureErrorThreshold: 3,
  workerPollIntervalMs: 60_000,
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
}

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
