import { seedData } from '@/data/seed'
import { verificationAdminConfig } from '@/config/verification'
import type { LimitCheckResult } from '@/services/limits/subscriptionLimitService'

/**
 * Verification credit architecture.
 * Does NOT finalize production billing — never deduct from the browser as authority.
 */
const reservations = new Map<
  string,
  { tenantId: string; amount: number; createdAt: number }
>()

export const verificationCreditService = {
  async estimateCost(leadCount: number): Promise<{ estimatedCredits: number }> {
    return {
      estimatedCredits: Math.max(0, leadCount) * verificationAdminConfig.estimatedCreditsPerLead,
    }
  },

  async canVerify(tenantId: string, leadCount = 1): Promise<LimitCheckResult> {
    const account = seedData.creditAccounts.find((a) => a.tenantId === tenantId)
    const required = (await this.estimateCost(leadCount)).estimatedCredits
    if (!account) {
      return {
        allowed: false,
        reason: 'Insufficient lead credits.',
        current: 0,
        limit: required,
      }
    }
    const remaining =
      account.remainingCredits != null
        ? account.remainingCredits
        : account.monthlyLimit == null
          ? null
          : Math.max(0, account.monthlyLimit - account.usedCredits)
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

  async reserveCredits(input: {
    tenantId: string
    reservationId: string
    leadCount: number
  }): Promise<{ reservationId: string; amount: number }> {
    const check = await this.canVerify(input.tenantId, input.leadCount)
    if (!check.allowed) {
      throw new Error(check.reason ?? 'Insufficient lead credits.')
    }
    const amount = (await this.estimateCost(input.leadCount)).estimatedCredits
    reservations.set(input.reservationId, {
      tenantId: input.tenantId,
      amount,
      createdAt: Date.now(),
    })
    return { reservationId: input.reservationId, amount }
  },

  async releaseCredits(reservationId: string): Promise<void> {
    reservations.delete(reservationId)
  },

  /**
   * Foundation only — records intent. Production deduction lands in billing prompt.
   * Does not mutate balances from the UI as a source of truth.
   */
  async consumeCredits(reservationId: string): Promise<{ consumed: number; deferred: true }> {
    const reservation = reservations.get(reservationId)
    const consumed = reservation?.amount ?? 0
    reservations.delete(reservationId)
    return { consumed, deferred: true }
  },

  /** Test helper */
  reset(): void {
    reservations.clear()
  },
}
