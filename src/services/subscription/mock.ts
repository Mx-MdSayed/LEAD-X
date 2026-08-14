import type { SubscriptionService } from './types'
import type { PlanId } from '@/config/plans'
import { getActivePlans } from '@/config/plans'
import type { Subscription } from '@/types'
import { seedData } from '@/data/seed'
import { AppError } from '@/lib/errors'

export class MockSubscriptionService implements SubscriptionService {
  async getSubscription(tenantId: string): Promise<Subscription | null> {
    return seedData.subscriptions.find((s) => s.tenantId === tenantId) ?? null
  }

  async listPlans(): Promise<PlanId[]> {
    return getActivePlans().map((p) => p.id)
  }

  async changePlan(tenantId: string, planId: PlanId): Promise<Subscription> {
    const existing = await this.getSubscription(tenantId)
    if (!existing) {
      throw new AppError('Subscription not found', { code: 'not_found', status: 404 })
    }
    existing.planId = planId
    existing.status = planId === 'trial' ? 'trialing' : 'active'
    existing.updatedAt = new Date().toISOString()
    return existing
  }

  async cancel(tenantId: string, atPeriodEnd = true): Promise<Subscription> {
    const existing = await this.getSubscription(tenantId)
    if (!existing) {
      throw new AppError('Subscription not found', { code: 'not_found', status: 404 })
    }
    existing.cancelAtPeriodEnd = atPeriodEnd
    if (!atPeriodEnd) existing.status = 'cancelled'
    existing.updatedAt = new Date().toISOString()
    return existing
  }
}
