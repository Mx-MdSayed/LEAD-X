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
