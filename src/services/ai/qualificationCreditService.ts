import { seedData } from '@/data/seed'
import { qualificationAdminConfig } from '@/config/qualification'
import type { LimitCheckResult } from '@/services/limits/subscriptionLimitService'
import { creditService } from '@/services/credits/creditService'

/**
 * AI qualification credits — Prompt 08 creditService ledger.
 */
export const qualificationCreditService = {
  async estimateCost(leadCount: number): Promise<{ estimatedCredits: number }> {
    return {
      estimatedCredits:
        Math.max(0, leadCount) * qualificationAdminConfig.estimatedCreditsPerLead,
    }
  },

  async canQualify(tenantId: string, leadCount = 1): Promise<LimitCheckResult> {
    const required = (await this.estimateCost(leadCount)).estimatedCredits
    if (required <= 0) return { allowed: true, limit: 0 }
    const check = await creditService.canReserve(tenantId, required)
    if (!check.allowed) {
      return {
        allowed: false,
        reason: check.reason ?? 'Insufficient lead credits.',
        current: check.available,
        limit: required,
      }
    }
    const now = Date.now()
    const dayAgo = now - 86400000
    const monthAgo = now - 30 * 86400000
    const usage = (seedData.aiUsageRecords ?? []).filter((r) => r.tenantId === tenantId)
    const daily = usage.filter((r) => new Date(r.createdAt).getTime() >= dayAgo).length
    const monthly = usage.filter((r) => new Date(r.createdAt).getTime() >= monthAgo).length
    if (daily + leadCount > qualificationAdminConfig.defaultDailyAiLimit) {
      return {
        allowed: false,
        reason: 'Daily AI qualification limit reached.',
        current: daily,
        limit: qualificationAdminConfig.defaultDailyAiLimit,
      }
    }
    if (monthly + leadCount > qualificationAdminConfig.defaultMonthlyAiLimit) {
      return {
        allowed: false,
        reason: 'Monthly AI qualification limit reached.',
        current: monthly,
        limit: qualificationAdminConfig.defaultMonthlyAiLimit,
      }
    }
    return { allowed: true, current: check.available, limit: required }
  },

  async reserveCredits(input: {
    tenantId: string
    reservationId: string
    leadCount: number
    referenceId?: string
  }): Promise<{ reservationId: string; amount: number }> {
    const check = await this.canQualify(input.tenantId, input.leadCount)
    if (!check.allowed) throw new Error(check.reason ?? 'Insufficient lead credits.')
    const amount = (await this.estimateCost(input.leadCount)).estimatedCredits
    if (amount <= 0) return { reservationId: input.reservationId, amount: 0 }
    await creditService.reserve({
      tenantId: input.tenantId,
      amount,
      reservationId: input.reservationId,
      referenceType: 'ai_qualification',
      referenceId: input.referenceId ?? input.reservationId,
      description: `AI qualification reservation (${input.leadCount} lead(s))`,
    })
    return { reservationId: input.reservationId, amount }
  },

  async releaseCredits(reservationId: string): Promise<void> {
    await creditService.release(reservationId)
  },

  async consumeCredits(
    reservationId: string,
  ): Promise<{ consumed: number; deferred: false }> {
    try {
      const result = await creditService.consume({
        reservationId,
        description: 'AI qualification credit consumption',
        referenceType: 'ai_qualification',
      })
      return { consumed: result.consumed, deferred: false }
    } catch {
      return { consumed: 0, deferred: false }
    }
  },

  reset(): void {
    // ledger owned by creditService
  },
}
