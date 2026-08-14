import { seedData } from '@/data/seed'
import { qualificationAdminConfig } from '@/config/qualification'
import type { LimitCheckResult } from '@/services/limits/subscriptionLimitService'

const reservations = new Map<string, { tenantId: string; amount: number }>()

export const qualificationCreditService = {
  async estimateCost(leadCount: number): Promise<{ estimatedCredits: number }> {
    return {
      estimatedCredits:
        Math.max(0, leadCount) * qualificationAdminConfig.estimatedCreditsPerLead,
    }
  },

  async canQualify(tenantId: string, leadCount = 1): Promise<LimitCheckResult> {
    const account = seedData.creditAccounts.find((a) => a.tenantId === tenantId)
    const required = (await this.estimateCost(leadCount)).estimatedCredits
    if (!account) {
      return { allowed: false, reason: 'Insufficient lead credits.', current: 0, limit: required }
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
    const check = await this.canQualify(input.tenantId, input.leadCount)
    if (!check.allowed) throw new Error(check.reason ?? 'Insufficient lead credits.')
    const amount = (await this.estimateCost(input.leadCount)).estimatedCredits
    reservations.set(input.reservationId, { tenantId: input.tenantId, amount })
    return { reservationId: input.reservationId, amount }
  },

  async releaseCredits(reservationId: string): Promise<void> {
    reservations.delete(reservationId)
  },

  async consumeCredits(reservationId: string): Promise<{ consumed: number; deferred: true }> {
    const amount = reservations.get(reservationId)?.amount ?? 0
    reservations.delete(reservationId)
    return { consumed: amount, deferred: true }
  },

  reset(): void {
    reservations.clear()
  },
}
