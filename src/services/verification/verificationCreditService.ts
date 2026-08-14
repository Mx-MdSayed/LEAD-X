import { seedData } from '@/data/seed'
import { verificationAdminConfig } from '@/config/verification'
import type { LimitCheckResult } from '@/services/limits/subscriptionLimitService'
import { creditService } from '@/services/credits/creditService'

/**
 * Verification credit architecture (Prompt 11).
 * Uses Prompt 08 creditService: reserve → consume / release.
 * Never deducts from the browser as authority.
 */
export const verificationCreditService = {
  async estimateCost(leadCount: number): Promise<{ estimatedCredits: number }> {
    return {
      estimatedCredits: Math.max(0, leadCount) * verificationAdminConfig.estimatedCreditsPerLead,
    }
  },

  async canVerify(tenantId: string, leadCount = 1): Promise<LimitCheckResult> {
    const required = (await this.estimateCost(leadCount)).estimatedCredits
    if (required <= 0) {
      return { allowed: true, current: undefined, limit: 0 }
    }
    const check = await creditService.canReserve(tenantId, required)
    if (!check.allowed) {
      return {
        allowed: false,
        reason: check.reason ?? 'Insufficient lead credits.',
        current: check.available,
        limit: required,
      }
    }
    // Soft daily/monthly limits (foundation)
    const now = Date.now()
    const dayAgo = now - 24 * 60 * 60 * 1000
    const monthAgo = now - 30 * 24 * 60 * 60 * 1000
    const jobs = (seedData.leadVerificationJobs ?? []).filter((j) => j.tenantId === tenantId)
    const daily = jobs.filter((j) => new Date(j.createdAt).getTime() >= dayAgo).length
    const monthly = jobs.filter((j) => new Date(j.createdAt).getTime() >= monthAgo).length
    if (daily + leadCount > verificationAdminConfig.defaultDailyVerificationLimit) {
      return {
        allowed: false,
        reason: 'Daily verification limit reached for this plan.',
        current: daily,
        limit: verificationAdminConfig.defaultDailyVerificationLimit,
      }
    }
    if (monthly + leadCount > verificationAdminConfig.defaultMonthlyVerificationLimit) {
      return {
        allowed: false,
        reason: 'Monthly verification limit reached for this plan.',
        current: monthly,
        limit: verificationAdminConfig.defaultMonthlyVerificationLimit,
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
    const check = await this.canVerify(input.tenantId, input.leadCount)
    if (!check.allowed) {
      throw new Error(check.reason ?? 'Insufficient lead credits.')
    }
    const amount = (await this.estimateCost(input.leadCount)).estimatedCredits
    if (amount <= 0) {
      return { reservationId: input.reservationId, amount: 0 }
    }
    await creditService.reserve({
      tenantId: input.tenantId,
      amount,
      reservationId: input.reservationId,
      referenceType: 'verification',
      referenceId: input.referenceId ?? input.reservationId,
      description: `Verification reservation (${input.leadCount} lead(s))`,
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
        description: 'Verification credit consumption',
        referenceType: 'verification',
      })
      return { consumed: result.consumed, deferred: false }
    } catch {
      // Zero-amount / missing reservation (free signals)
      return { consumed: 0, deferred: false }
    }
  },

  /** Test helper — clears only local soft-limit tracking via jobs; credit ledger via creditService */
  reset(): void {
    // no local reservation map; creditService owns ledger
  },
}
