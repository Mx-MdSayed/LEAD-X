import type {
  CheckoutInput,
  CheckoutSession,
  ExtendedPaymentProvider,
  PaymentCustomer,
  ProviderPaymentResult,
} from './types'
import type { PlanId } from '@/config/plans'
import type { Subscription } from '@/types'
import { AppError } from '@/lib/errors'
import { env } from '@/config/env'
import { MockPaymentProvider } from './mock'

/**
 * Razorpay adapter foundation (India).
 * Server secrets (RAZORPAY_KEY_SECRET, webhook secret) must never be VITE_*.
 * Until server keys are configured, development falls back to mock verify paths.
 */
export class RazorpayPaymentProvider implements ExtendedPaymentProvider {
  private readonly mock = new MockPaymentProvider()
  private readonly hasServerKey = false

  private async fallback<T>(fn: () => Promise<T>, message: string): Promise<T> {
    if (this.hasServerKey) {
      throw new AppError(message, { code: 'provider_unavailable', status: 503 })
    }
    if (env.appEnv === 'production') {
      throw new AppError('Razorpay is not configured for production.', {
        code: 'provider_unavailable',
        status: 503,
      })
    }
    return fn()
  }

  async createCustomer(input: {
    tenantId: string
    email: string
    name: string
  }): Promise<PaymentCustomer> {
    return this.fallback(() => this.mock.createCustomer(input), 'Razorpay is not configured.')
  }

  async createCheckout(input: CheckoutInput): Promise<CheckoutSession> {
    return this.fallback(
      () => this.mock.createCheckout(input),
      'Razorpay checkout is not configured.',
    )
  }

  async createPayment(input: {
    tenantId: string
    amount: number
    currency: string
    planId: PlanId
    customerId: string
    metadata?: Record<string, unknown>
  }): Promise<ProviderPaymentResult> {
    return this.fallback(
      () => this.mock.createPayment(input),
      'Razorpay payments are not configured.',
    )
  }

  async verifyPayment(input: {
    providerPaymentId: string
    outcome?: 'success' | 'failed' | 'cancelled'
  }): Promise<ProviderPaymentResult> {
    return this.fallback(
      () => this.mock.verifyPayment(input),
      'Razorpay verification is not configured.',
    )
  }

  async createSubscription(input: {
    tenantId: string
    planId: PlanId
  }): Promise<Subscription> {
    return this.fallback(
      () => this.mock.createSubscription(input),
      'Razorpay subscriptions are not configured.',
    )
  }

  async cancelSubscription(subscriptionId: string): Promise<Subscription> {
    return this.fallback(
      () => this.mock.cancelSubscription(subscriptionId),
      'Razorpay cancel is not configured.',
    )
  }

  async pauseSubscription(subscriptionId: string): Promise<Subscription> {
    return this.fallback(
      () => this.mock.pauseSubscription(subscriptionId),
      'Razorpay pause is not configured.',
    )
  }

  async resumeSubscription(subscriptionId: string): Promise<Subscription> {
    return this.fallback(
      () => this.mock.resumeSubscription(subscriptionId),
      'Razorpay resume is not configured.',
    )
  }

  async updateSubscription(subscriptionId: string, planId: PlanId): Promise<Subscription> {
    return this.fallback(
      () => this.mock.updateSubscription(subscriptionId, planId),
      'Razorpay update is not configured.',
    )
  }

  async getSubscription(subscriptionId: string): Promise<Subscription | null> {
    return this.fallback(
      () => this.mock.getSubscription(subscriptionId),
      'Razorpay get subscription is not configured.',
    )
  }

  async refundPayment(providerPaymentId: string): Promise<{ refunded: true }> {
    void providerPaymentId
    return this.fallback(() => this.mock.refundPayment(), 'Razorpay refund is not configured.')
  }

  async handleWebhook(): Promise<{ received: true }> {
    if (!this.hasServerKey && env.appEnv === 'production') {
      throw new AppError('Razorpay webhooks are not configured.', {
        code: 'provider_unavailable',
        status: 503,
      })
    }
    return { received: true }
  }
}
