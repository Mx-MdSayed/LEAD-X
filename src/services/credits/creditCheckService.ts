import { seedData } from '@/data/seed'
import type { LimitCheckResult } from '@/services/limits/subscriptionLimitService'
import { getCreditCost } from '@/config/billing'
import { creditService } from '@/services/credits/creditService'
import { subscriptionBillingService } from '@/services/billing/subscriptionBillingService'
import { planLimitService } from '@/services/limits/planLimitService'

/**
 * Credit check for discovery — uses creditService + plan limits.
 * Does not charge for page views / filters / sorts.
 */
export const creditCheckService = {
  async canDiscover(tenantId: string): Promise<LimitCheckResult> {
    try {
      subscriptionBillingService.assertSubscriptionAllowsBillableOps(tenantId)
    } catch (error) {
      return {
        allowed: false,
        reason: error instanceof Error ? error.message : 'Subscription inactive.',
        current: 0,
        limit: 0,
      }
    }

    const daily = await planLimitService.canUseFeature(tenantId, 'daily_leads')
    if (!daily.allowed) return daily
    const monthly = await planLimitService.canUseFeature(tenantId, 'monthly_leads')
    if (!monthly.allowed) return monthly

    const required = getCreditCost('lead_discovery')
    const check = await creditService.canReserve(tenantId, required)
    if (!check.allowed) {
      return {
        allowed: false,
        reason: check.reason ?? 'Insufficient lead credits.',
        current: check.available,
        limit: required,
      }
    }
    return { allowed: true, current: check.available, limit: required }
  },
}

export const creditUsageService = {
  async previewUsage(tenantId: string): Promise<{
    estimatedCredits: number
    remaining: number | null
    sufficient: boolean
  }> {
    const estimatedCredits = getCreditCost('lead_discovery')
    const account = seedData.creditAccounts.find((a) => a.tenantId === tenantId)
    const remaining = account
      ? Math.max(0, (account.balance ?? 0) - (account.reserved ?? 0))
      : null
    return {
      estimatedCredits,
      remaining,
      sufficient: remaining == null || remaining >= estimatedCredits,
    }
  },
}
