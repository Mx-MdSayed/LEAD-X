import type {
  CheckoutInput,
  CheckoutSession,
  ExtendedPaymentProvider,
  PaymentCustomer,
  ProviderPaymentResult,
} from './types'
import type { PlanId } from '@/config/plans'
import type { Subscription } from '@/types'
import { seedData } from '@/data/seed'
import { AppError } from '@/lib/errors'
import { env } from '@/config/env'

/**
 * Development-only mock payment provider.
 * Simulates SUCCESS / FAILED / CANCELLED.
 * Must NOT be used as a real production gateway.
 */
export class MockPaymentProvider implements ExtendedPaymentProvider {
  private assertDevOnly() {
    if (env.appEnv === 'production') {
      throw new AppError('MockPaymentProvider is not allowed in production.', {
        code: 'validation_failed',
        status: 500,
      })
    }
  }

  async createCustomer(input: {
    tenantId: string
    email: string
    name: string
  }): Promise<PaymentCustomer> {
    this.assertDevOnly()
    void input.email
    void input.name
    return { id: `cus_mock_${input.tenantId}`, tenantId: input.tenantId }
  }

  async createCheckout(input: CheckoutInput): Promise<CheckoutSession> {
    this.assertDevOnly()
    return {
      id: `checkout_${crypto.randomUUID()}`,
      url: input.successUrl,
    }
  }

  async createPayment(input: {
    tenantId: string
    amount: number
    currency: string
    planId: PlanId
    customerId: string
    metadata?: Record<string, unknown>
  }): Promise<ProviderPaymentResult> {
    this.assertDevOnly()
    void input
    return {
      providerPaymentId: `mock_pay_${crypto.randomUUID()}`,
      status: 'pending',
    }
  }

  async verifyPayment(input: {
    providerPaymentId: string
    outcome?: 'success' | 'failed' | 'cancelled'
  }): Promise<ProviderPaymentResult> {
    this.assertDevOnly()
    const outcome = input.outcome ?? 'success'
    return {
      providerPaymentId: input.providerPaymentId,
      status: outcome,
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
      billingInterval: 'monthly',
      provider: 'mock',
      providerCustomerId: `cus_mock_${input.tenantId}`,
      providerSubscriptionId: `mock_${crypto.randomUUID()}`,
      currentPeriodStart: now,
      currentPeriodEnd: new Date(Date.now() + 1000 * 60 * 60 * 24 * 30).toISOString(),
      trialStart: input.planId === 'trial' ? now : null,
      trialEnd:
        input.planId === 'trial'
          ? new Date(Date.now() + 30 * 86400000).toISOString()
          : null,
      cancelAtPeriodEnd: false,
      cancelledAt: null,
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
    sub.cancelledAt = new Date().toISOString()
    sub.updatedAt = sub.cancelledAt
    return sub
  }

  async pauseSubscription(subscriptionId: string): Promise<Subscription> {
    const sub = seedData.subscriptions.find((s) => s.id === subscriptionId)
    if (!sub) throw new AppError('Subscription not found', { code: 'not_found', status: 404 })
    sub.status = 'paused'
    sub.updatedAt = new Date().toISOString()
    return sub
  }

  async resumeSubscription(subscriptionId: string): Promise<Subscription> {
    const sub = seedData.subscriptions.find((s) => s.id === subscriptionId)
    if (!sub) throw new AppError('Subscription not found', { code: 'not_found', status: 404 })
    sub.status = 'active'
    sub.updatedAt = new Date().toISOString()
    return sub
  }

  async updateSubscription(subscriptionId: string, planId: PlanId): Promise<Subscription> {
    const sub = seedData.subscriptions.find((s) => s.id === subscriptionId)
    if (!sub) {
      throw new AppError('Subscription not found', { code: 'not_found', status: 404 })
    }
    // Provider-side plan change only — app activation still requires verified payment
    sub.planId = planId
    sub.updatedAt = new Date().toISOString()
    return sub
  }

  async getSubscription(subscriptionId: string): Promise<Subscription | null> {
    return seedData.subscriptions.find((s) => s.id === subscriptionId) ?? null
  }

  async refundPayment(): Promise<{ refunded: true }> {
    return { refunded: true }
  }

  async handleWebhook(): Promise<{ received: true }> {
    return { received: true }
  }
}
