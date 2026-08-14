import { seedData } from '@/data/seed'
import type { LimitCheckResult } from '@/services/limits/subscriptionLimitService'
import { leadProviderConfig } from '@/config/leadProvider'

/**
 * Credit check foundation for discovery.
 * Does NOT deduct credits yet — that lands in the subscription/credit prompt.
 */
export const creditCheckService = {
  async canDiscover(tenantId: string): Promise<LimitCheckResult> {
    const account = seedData.creditAccounts.find((a) => a.tenantId === tenantId)
    if (!account) {
      return {
        allowed: false,
        reason: 'Insufficient lead credits.',
        current: 0,
        limit: 0,
      }
    }
    const remaining =
      account.remainingCredits != null
        ? account.remainingCredits
        : account.monthlyLimit == null
          ? null
          : Math.max(0, account.monthlyLimit - account.usedCredits)
    const required = leadProviderConfig.estimatedCreditsPerJob
    if (remaining != null && remaining < required) {
      return {
        allowed: false,
        reason: 'Insufficient lead credits.',
        current: remaining,
        limit: required,
      }
    }
    return { allowed: true, current: remaining ?? undefined, limit: required }
  },
}

export const creditUsageService = {
  async previewUsage(tenantId: string): Promise<{
    estimatedCredits: number
    remaining: number | null
    sufficient: boolean
  }> {
    const account = seedData.creditAccounts.find((a) => a.tenantId === tenantId)
    const remaining = !account
      ? null
      : account.remainingCredits != null
        ? account.remainingCredits
        : account.monthlyLimit == null
          ? null
          : Math.max(0, account.monthlyLimit - account.usedCredits)
    const estimatedCredits = leadProviderConfig.estimatedCreditsPerJob
    return {
      estimatedCredits,
      remaining,
      sufficient: remaining == null || remaining >= estimatedCredits,
    }
  },
}
