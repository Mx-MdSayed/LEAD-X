import type {
  CheckoutInput,
  CheckoutSession,
  PaymentProvider,
} from './types'
import type { PlanId } from '@/config/plans'
import type { Subscription } from '@/types'
import { seedData } from '@/data/seed'
import { AppError } from '@/lib/errors'

/**
 * Mock payment provider — no real gateway integration.
 */
export class MockPaymentProvider implements PaymentProvider {
  async createCheckout(input: CheckoutInput): Promise<CheckoutSession> {
    return {
      id: `checkout_${crypto.randomUUID()}`,
      url: `${input.successUrl}?mock_checkout=1&plan=${input.planId}`,
    }
  }

  async createSubscription(input: {
    tenantId: string
    planId: PlanId
  }): Promise<Subscription> {
    const now = new Date().toISOString()
    const subscription: Subscription = {
      id: `sub_${crypto.randomUUID()}`,
      tenantId: input.tenantId,
      planId: input.planId,
      status: input.planId === 'trial' ? 'trialing' : 'active',
      currentPeriodStart: now,
      currentPeriodEnd: new Date(Date.now() + 1000 * 60 * 60 * 24 * 30).toISOString(),
      cancelAtPeriodEnd: false,
      externalSubscriptionId: `mock_${crypto.randomUUID()}`,
      createdAt: now,
      updatedAt: now,
    }
    seedData.subscriptions.push(subscription)
    return subscription
  }

  async cancelSubscription(subscriptionId: string): Promise<Subscription> {
    const sub = seedData.subscriptions.find((s) => s.id === subscriptionId)
    if (!sub) {
      throw new AppError('Subscription not found', { code: 'not_found', status: 404 })
    }
    sub.cancelAtPeriodEnd = true
    sub.updatedAt = new Date().toISOString()
    return sub
  }

  async updateSubscription(subscriptionId: string, planId: PlanId): Promise<Subscription> {
    const sub = seedData.subscriptions.find((s) => s.id === subscriptionId)
    if (!sub) {
      throw new AppError('Subscription not found', { code: 'not_found', status: 404 })
    }
    sub.planId = planId
    sub.updatedAt = new Date().toISOString()
    return sub
  }

  async getSubscription(subscriptionId: string): Promise<Subscription | null> {
    return seedData.subscriptions.find((s) => s.id === subscriptionId) ?? null
  }

  async handleWebhook(): Promise<{ received: true }> {
    return { received: true }
  }
}
