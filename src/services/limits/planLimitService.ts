import type { PlanFeatureKey, PlanId } from '@/config/plans'
import { getPlanById, hasPlanFeature } from '@/config/plans'
import { seedData } from '@/data/seed'
import { AppError } from '@/lib/errors'
import {
  delay,
  requireAuthContext,
} from '@/services/session/context'
import { dateKeyInTimezone } from '@/lib/timezone'

export interface LimitCheckResult {
  allowed: boolean
  reason?: string
  limit?: number | null
  current?: number
}

function currentSubscription(tenantId: string) {
  return seedData.subscriptions.find(
    (s) =>
      s.tenantId === tenantId &&
      (s.status === 'active' || s.status === 'trialing' || s.status === 'past_due'),
  )
}

function ensureUsagePeriod(tenantId: string, subscriptionId: string) {
  if (!seedData.usagePeriods) seedData.usagePeriods = []
  if (!seedData.usageRecords) seedData.usageRecords = []
  const sub = seedData.subscriptions.find((s) => s.id === subscriptionId)
  let period = seedData.usagePeriods.find(
    (p) =>
      p.tenantId === tenantId &&
      p.subscriptionId === subscriptionId &&
      p.periodStart === (sub?.currentPeriodStart ?? '') &&
      p.periodEnd === (sub?.currentPeriodEnd ?? ''),
  )
  if (!period && sub) {
    period = {
      id: `up_${crypto.randomUUID()}`,
      tenantId,
      subscriptionId,
      periodStart: sub.currentPeriodStart,
      periodEnd: sub.currentPeriodEnd,
      createdAt: new Date().toISOString(),
    }
    seedData.usagePeriods.unshift(period)
  }
  return period
}

function usageQuantity(
  tenantId: string,
  feature: string,
): number {
  if (!seedData.usageRecords) return 0
  const sub = currentSubscription(tenantId)
  if (!sub) return 0
  const period = ensureUsagePeriod(tenantId, sub.id)
  if (!period) return 0
  return seedData.usageRecords
    .filter((r) => r.periodId === period.id && r.feature === feature)
    .reduce((sum, r) => sum + r.quantity, 0)
}

function dailyLeadsUsed(tenantId: string): number {
  const tz = 'Asia/Kolkata'
  const today = dateKeyInTimezone(new Date(), tz)
  if (!seedData.campaignDailyStats) return 0
  return seedData.campaignDailyStats
    .filter((s) => s.tenantId === tenantId && s.date === today)
    .reduce((sum, s) => sum + s.newLeads, 0)
}

/**
 * Server-side plan limit & feature access.
 * Never trusts frontend-submitted plan/usage values.
 */
export const planLimitService = {
  async getCurrentPlanId(tenantId: string): Promise<PlanId | null> {
    const sub = currentSubscription(tenantId)
    return sub?.planId ?? null
  },

  isUnlimited(planId: PlanId, feature: PlanFeatureKey): boolean {
    const plan = getPlanById(planId)
    const lim = plan.limits.find((l) => l.feature === feature)
    return Boolean(lim?.unlimited)
  },

  getLimit(planId: PlanId, feature: PlanFeatureKey): number | null {
    const plan = getPlanById(planId)
    const lim = plan.limits.find((l) => l.feature === feature)
    if (!lim) return null
    if (lim.unlimited) return null
    return lim.limitValue
  },

  async getUsage(
    tenantId: string,
    feature: PlanFeatureKey,
  ): Promise<number> {
    switch (feature) {
      case 'businesses':
        return seedData.businesses.filter(
          (b) => b.tenantId === tenantId && b.status !== 'archived',
        ).length
      case 'campaigns':
        return seedData.campaigns.filter(
          (c) => c.tenantId === tenantId && c.status === 'active',
        ).length
      case 'team_users':
        return seedData.members.filter(
          (m) => m.tenantId === tenantId && m.status === 'active',
        ).length
      case 'daily_leads':
        return dailyLeadsUsed(tenantId)
      case 'monthly_leads':
        return usageQuantity(tenantId, 'leads_delivered')
      case 'ai_qualifications':
        return usageQuantity(tenantId, 'ai_qualifications')
      case 'verifications':
        return usageQuantity(tenantId, 'verifications')
      case 'exports':
        return usageQuantity(tenantId, 'exports')
      default:
        return 0
    }
  },

  async getRemaining(
    tenantId: string,
    feature: PlanFeatureKey,
  ): Promise<number | null> {
    const planId = await this.getCurrentPlanId(tenantId)
    if (!planId) return 0
    if (this.isUnlimited(planId, feature)) return null
    const limit = this.getLimit(planId, feature)
    if (limit == null) return null
    const used = await this.getUsage(tenantId, feature)
    return Math.max(0, limit - used)
  },

  async canUseFeature(
    tenantId: string,
    feature: PlanFeatureKey,
    quantity = 1,
  ): Promise<LimitCheckResult> {
    const sub = currentSubscription(tenantId)
    if (!sub) {
      return {
        allowed: false,
        reason: 'No active subscription.',
        current: 0,
        limit: 0,
      }
    }
    // currentSubscription only returns active/trialing/past_due; expired/cancelled never reach here.
    // Billable ops remain gated by past_due grace + plan limits below.

    if (feature === 'api_access' || feature === 'advanced_analytics' || feature === 'priority_support') {
      const enabled = hasPlanFeature(sub.planId, feature)
      return {
        allowed: enabled,
        reason: enabled ? undefined : 'Feature not included in your plan.',
        current: enabled ? 1 : 0,
        limit: enabled ? 1 : 0,
      }
    }

    if (this.isUnlimited(sub.planId, feature)) {
      return { allowed: true, current: await this.getUsage(tenantId, feature), limit: null }
    }
    const limit = this.getLimit(sub.planId, feature)
    const used = await this.getUsage(tenantId, feature)
    if (limit != null && used + quantity > limit) {
      const reason =
        feature === 'campaigns'
          ? `Your plan's active campaign limit (${limit}) has been reached.`
          : feature === 'businesses'
            ? `Your plan's business limit (${limit}) has been reached.`
            : `Plan limit reached for ${feature.replace(/_/g, ' ')}.`
      return {
        allowed: false,
        reason,
        current: used,
        limit,
      }
    }
    return { allowed: true, current: used, limit: limit ?? undefined }
  },

  async recordUsage(input: {
    tenantId: string
    feature:
      | 'leads_discovered'
      | 'leads_delivered'
      | 'verifications'
      | 'ai_qualifications'
      | 'exports'
    quantity: number
    creditsUsed?: number
  }): Promise<void> {
    if (!seedData.usageRecords) seedData.usageRecords = []
    const sub = currentSubscription(input.tenantId)
    if (!sub) return
    const period = ensureUsagePeriod(input.tenantId, sub.id)
    if (!period) return
    seedData.usageRecords.unshift({
      id: `ur_${crypto.randomUUID()}`,
      tenantId: input.tenantId,
      periodId: period.id,
      feature: input.feature,
      quantity: input.quantity,
      creditsUsed: input.creditsUsed ?? 0,
      createdAt: new Date().toISOString(),
    })
  },

  async getUsageSnapshot(tenantId?: string) {
    await delay(10)
    const ctx = requireAuthContext()
    const tid = tenantId ?? ctx.tenant.id
    if (tid !== ctx.tenant.id && !ctx.user.isSuperAdmin) {
      throw new AppError('Forbidden', { code: 'forbidden', status: 403 })
    }
    const planId = await this.getCurrentPlanId(tid)
    if (!planId) return null
    const plan = getPlanById(planId)
    const features: PlanFeatureKey[] = [
      'monthly_leads',
      'ai_qualifications',
      'verifications',
      'exports',
      'campaigns',
      'businesses',
    ]
    const cards = []
    for (const f of features) {
      const unlimited = this.isUnlimited(planId, f)
      const limit = this.getLimit(planId, f)
      const used = await this.getUsage(tid, f)
      cards.push({
        feature: f,
        used,
        limit,
        unlimited,
        label: f.replace(/_/g, ' '),
      })
    }
    return { planId, planName: plan.name, cards }
  },
}
