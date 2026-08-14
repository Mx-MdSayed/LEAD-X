import type { PlanId } from '@/config/plans'
import type { Subscription } from '@/types'

export interface SubscriptionService {
  getSubscription(tenantId: string): Promise<Subscription | null>
  listPlans(): Promise<PlanId[]>
  changePlan(tenantId: string, planId: PlanId): Promise<Subscription>
  cancel(tenantId: string, atPeriodEnd?: boolean): Promise<Subscription>
}
