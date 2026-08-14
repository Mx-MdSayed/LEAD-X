import type { PlanId } from '@/config/plans'
import type { Subscription } from '@/types'

export interface CheckoutInput {
  tenantId: string
  planId: PlanId
  successUrl: string
  cancelUrl: string
}

export interface CheckoutSession {
  id: string
  url: string
}

export interface PaymentCustomer {
  id: string
  tenantId: string
}

export interface ProviderPaymentResult {
  providerPaymentId: string
  status: 'pending' | 'success' | 'failed' | 'cancelled'
}

/** Legacy interface retained for compatibility */
export interface PaymentProvider {
  createCheckout(input: CheckoutInput): Promise<CheckoutSession>
  createSubscription(input: {
    tenantId: string
    planId: PlanId
  }): Promise<Subscription>
  cancelSubscription(subscriptionId: string): Promise<Subscription>
  updateSubscription(subscriptionId: string, planId: PlanId): Promise<Subscription>
  getSubscription(subscriptionId: string): Promise<Subscription | null>
  handleWebhook(payload: unknown, signature?: string): Promise<{ received: true }>
}

/**
 * Extended adapter surface for Indian gateways (Razorpay/Cashfree/PayU).
 * Secrets stay server-side — never VITE_*.
 */
export interface ExtendedPaymentProvider extends PaymentProvider {
  createCustomer(input: {
    tenantId: string
    email: string
    name: string
  }): Promise<PaymentCustomer>
  createPayment(input: {
    tenantId: string
    amount: number
    currency: string
    planId: PlanId
    customerId: string
    metadata?: Record<string, unknown>
  }): Promise<ProviderPaymentResult>
  verifyPayment(input: {
    providerPaymentId: string
    outcome?: 'success' | 'failed' | 'cancelled'
  }): Promise<ProviderPaymentResult>
  pauseSubscription(subscriptionId: string): Promise<Subscription>
  resumeSubscription(subscriptionId: string): Promise<Subscription>
  refundPayment(providerPaymentId: string): Promise<{ refunded: true }>
}
