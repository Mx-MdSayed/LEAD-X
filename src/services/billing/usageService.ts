/**
 * Prompt 14 — Usage metering service.
 * Extends planLimitService; never calculate usage only from frontend state.
 */
import type { UsageDashboardSummary, UsageFeature } from '@/types'
import type { PlanFeatureKey, PlanId } from '@/config/plans'
import { getPlanById, normalizePlanId } from '@/config/plans'
import { seedData } from '@/data/seed'
import { AppError } from '@/lib/errors'
import {
  delay,
  requireAuthContext,
  requirePermission,
} from '@/services/session/context'
import { planLimitService } from '@/services/limits/planLimitService'
import { dateKeyInTimezone } from '@/lib/timezone'

const usageLocks = new Map<string, Promise<void>>()

async function withUsageLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const prev = usageLocks.get(key) ?? Promise.resolve()
  let release!: () => void
  const gate = new Promise<void>((r) => {
    release = r
  })
  usageLocks.set(
    key,
    prev.then(() => gate),
  )
  await prev
  try {
    return await fn()
  } finally {
    release()
    if (usageLocks.get(key) === gate) usageLocks.delete(key)
  }
}

function currentSubscription(tenantId: string) {
  return seedData.subscriptions.find(
    (s) =>
      s.tenantId === tenantId &&
      (s.status === 'active' || s.status === 'trialing' || s.status === 'past_due'),
  )
}

function ensurePeriod(tenantId: string) {
  if (!seedData.usagePeriods) seedData.usagePeriods = []
  if (!seedData.usageRecords) seedData.usageRecords = []
  const sub = currentSubscription(tenantId)
  if (!sub) return null
  let period = seedData.usagePeriods.find(
    (p) =>
      p.tenantId === tenantId &&
      p.subscriptionId === sub.id &&
      p.periodStart === sub.currentPeriodStart &&
      p.periodEnd === sub.currentPeriodEnd,
  )
  if (!period) {
    period = {
      id: `up_${crypto.randomUUID()}`,
      tenantId,
      subscriptionId: sub.id,
      periodStart: sub.currentPeriodStart,
      periodEnd: sub.currentPeriodEnd,
      createdAt: new Date().toISOString(),
    }
    seedData.usagePeriods.unshift(period)
  }
  return period
}

const METRIC_TO_FEATURE: Partial<Record<UsageFeature, PlanFeatureKey>> = {
  leads_delivered: 'monthly_leads',
  leads_discovered: 'monthly_leads',
  verifications: 'verifications',
  ai_qualifications: 'ai_qualifications',
  exports: 'exports',
  campaigns_created: 'campaigns',
  businesses_created: 'businesses',
  team_members: 'team_users',
}

const LABELS: Record<UsageFeature, string> = {
  leads_discovered: 'Leads discovered',
  leads_delivered: 'Leads delivered',
  verifications: 'Verifications',
  ai_qualifications: 'AI qualifications',
  exports: 'Exports',
  manual_runs: 'Manual runs',
  campaigns_created: 'Campaigns created',
  businesses_created: 'Businesses created',
  team_members: 'Team members',
}

function quantityFor(tenantId: string, metric: UsageFeature, periodId: string): number {
  return seedData.usageRecords
    .filter(
      (r) =>
        r.tenantId === tenantId &&
        r.periodId === periodId &&
        (r.feature === metric || r.metric === metric),
    )
    .reduce((s, r) => s + r.quantity, 0)
}

function resolveLimit(planId: PlanId, metric: UsageFeature): {
  limit: number | null
  unlimited: boolean
} {
  const plan = getPlanById(planId)
  if (metric === 'manual_runs') {
    return {
      limit: plan.manualRunsLimit,
      unlimited: plan.manualRunsLimit == null,
    }
  }
  if (metric === 'leads_discovered' || metric === 'leads_delivered') {
    // Daily vs monthly: dashboard shows monthly for period; daily checked separately
    return {
      limit: plan.monthlyLeadLimit,
      unlimited: plan.monthlyLeadLimit == null && plan.limits.some((l) => l.feature === 'monthly_leads' && l.unlimited),
    }
  }
  const feature = METRIC_TO_FEATURE[metric]
  if (!feature) return { limit: null, unlimited: true }
  const lim = plan.limits.find((l) => l.feature === feature)
  if (!lim) return { limit: null, unlimited: true }
  return { limit: lim.unlimited ? null : lim.limitValue, unlimited: lim.unlimited }
}

/**
 * Server-side usage metering. Concurrent increments are serialized per tenant+metric.
 */
export const usageService = {
  async record(input: {
    tenantId: string
    metric: UsageFeature
    quantity?: number
    source?: string
    referenceId?: string | null
    creditsUsed?: number
  }): Promise<void> {
    await delay(5)
    const qty = input.quantity ?? 1
    await withUsageLock(`${input.tenantId}:${input.metric}`, async () => {
      const period = ensurePeriod(input.tenantId)
      if (!period) return
      seedData.usageRecords.unshift({
        id: `ur_${crypto.randomUUID()}`,
        tenantId: input.tenantId,
        periodId: period.id,
        subscriptionId: period.subscriptionId,
        feature: input.metric,
        metric: input.metric,
        quantity: qty,
        creditsUsed: input.creditsUsed ?? 0,
        source: input.source ?? null,
        referenceId: input.referenceId ?? null,
        periodStart: period.periodStart,
        periodEnd: period.periodEnd,
        createdAt: new Date().toISOString(),
      })
      // Also mirror into planLimitService period features when applicable
      if (
        input.metric === 'leads_delivered' ||
        input.metric === 'leads_discovered' ||
        input.metric === 'verifications' ||
        input.metric === 'ai_qualifications' ||
        input.metric === 'exports'
      ) {
        await planLimitService.recordUsage({
          tenantId: input.tenantId,
          feature: input.metric,
          quantity: qty,
          creditsUsed: input.creditsUsed ?? 0,
        })
      }
    })
  },

  async increment(
    tenantId: string,
    metric: UsageFeature,
    quantity = 1,
  ): Promise<void> {
    return this.record({ tenantId, metric, quantity })
  },

  async getUsage(tenantId: string, metric: UsageFeature): Promise<number> {
    await delay(5)
    const period = ensurePeriod(tenantId)
    if (!period) return 0
    if (metric === 'leads_delivered' || metric === 'leads_discovered') {
      // Include daily campaign stats within billing period window when present
      const fromDaily = (seedData.campaignDailyStats ?? [])
        .filter((s) => s.tenantId === tenantId)
        .reduce((sum, s) => sum + s.newLeads, 0)
      return Math.max(quantityFor(tenantId, metric, period.id), fromDaily)
    }
    return quantityFor(tenantId, metric, period.id)
  },

  async getRemaining(
    tenantId: string,
    metric: UsageFeature,
  ): Promise<number | null> {
    const sub = currentSubscription(tenantId)
    if (!sub) return 0
    const { limit, unlimited } = resolveLimit(normalizePlanId(sub.planId), metric)
    if (unlimited || limit == null) return null
    const used = await this.getUsage(tenantId, metric)
    return Math.max(0, limit - used)
  },

  async checkLimit(
    tenantId: string,
    metric: UsageFeature,
    quantity = 1,
  ): Promise<{ allowed: boolean; reason?: string; used: number; limit: number | null }> {
    const sub = currentSubscription(tenantId)
    if (!sub) {
      return { allowed: false, reason: 'No active subscription.', used: 0, limit: 0 }
    }
    const { limit, unlimited } = resolveLimit(normalizePlanId(sub.planId), metric)
    const used = await this.getUsage(tenantId, metric)
    if (unlimited || limit == null) return { allowed: true, used, limit: null }
    if (used + quantity > limit) {
      return {
        allowed: false,
        reason: `Plan limit reached for ${LABELS[metric].toLowerCase()}.`,
        used,
        limit,
      }
    }
    return { allowed: true, used, limit }
  },

  async resetPeriod(tenantId: string): Promise<void> {
    await delay(5)
    // Historical records remain; new period row is created on next ensurePeriod
    const sub = currentSubscription(tenantId)
    if (!sub) return
    ensurePeriod(tenantId)
  },

  async getUsageSummary(tenantId?: string): Promise<UsageDashboardSummary> {
    await delay(15)
    const ctx = requireAuthContext()
    requirePermission(ctx, 'subscription.view')
    const tid = tenantId ?? ctx.tenant.id
    if (tid !== ctx.tenant.id && !ctx.user.isSuperAdmin) {
      throw new AppError('Forbidden', { code: 'forbidden', status: 403 })
    }
    const sub = currentSubscription(tid)
    if (!sub) {
      return {
        periodStart: dateKeyInTimezone(new Date(), 'Asia/Kolkata'),
        periodEnd: dateKeyInTimezone(new Date(), 'Asia/Kolkata'),
        metrics: [],
      }
    }
    const planId = normalizePlanId(sub.planId)
    const metricsList: UsageFeature[] = [
      'leads_delivered',
      'verifications',
      'ai_qualifications',
      'exports',
      'manual_runs',
    ]
    const metrics = []
    for (const metric of metricsList) {
      const used = await this.getUsage(tid, metric)
      const { limit, unlimited } = resolveLimit(planId, metric)
      metrics.push({
        metric,
        label: LABELS[metric],
        used,
        limit: unlimited ? null : limit,
        remaining: unlimited || limit == null ? null : Math.max(0, limit - used),
        unlimited,
      })
    }
    return {
      periodStart: sub.currentPeriodStart,
      periodEnd: sub.currentPeriodEnd,
      metrics,
    }
  },

  async getDailyLeadUsage(tenantId: string, timezone = 'Asia/Kolkata'): Promise<{
    used: number
    limit: number | null
    remaining: number | null
  }> {
    const sub = currentSubscription(tenantId)
    if (!sub) return { used: 0, limit: 0, remaining: 0 }
    const plan = getPlanById(sub.planId)
    const today = dateKeyInTimezone(new Date(), timezone)
    const used = (seedData.campaignDailyStats ?? [])
      .filter((s) => s.tenantId === tenantId && s.date === today)
      .reduce((sum, s) => sum + s.newLeads, 0)
    const limit = plan.dailyLeadLimit
    return {
      used,
      limit,
      remaining: limit == null ? null : Math.max(0, limit - used),
    }
  },
}
