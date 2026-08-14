import { seedData } from '@/data/seed'
import { AppError } from '@/lib/errors'
import type { PlanId } from '@/config/plans'
import { subscriptionBillingService } from './subscriptionBillingService'
import { AUDIT_ACTIONS } from '@/types'

function ensure() {
  if (!seedData.paymentWebhookEvents) seedData.paymentWebhookEvents = []
  if (!seedData.payments) seedData.payments = []
}

function hashPayload(payload: unknown): string {
  return `h_${JSON.stringify(payload).length}_${String(JSON.stringify(payload)).slice(0, 64)}`
}

/**
 * Idempotent payment webhook handler.
 * Verifies provider signature (mock: fixed token) before mutating billing state.
 */
export const paymentWebhookService = {
  async handleProviderEvent(input: {
    provider: string
    eventId: string
    eventType: string
    payload: Record<string, unknown>
    signature?: string
  }): Promise<{ processed: boolean; duplicate?: boolean }> {
    ensure()

    // Signature verification — never trust arbitrary POSTs
    if (!this.verifySignature(input.provider, input.payload, input.signature)) {
      throw new AppError('Invalid webhook signature', {
        code: 'forbidden',
        status: 401,
      })
    }

    const existing = seedData.paymentWebhookEvents.find(
      (e) => e.provider === input.provider && e.eventId === input.eventId,
    )
    if (existing?.processed) {
      return { processed: false, duplicate: true }
    }

    const event =
      existing ??
      ({
        id: `pwe_${crypto.randomUUID()}`,
        provider: input.provider,
        eventId: input.eventId,
        eventType: input.eventType,
        payloadHash: hashPayload(input.payload),
        processed: false,
        processedAt: null,
        errorMessage: null,
        createdAt: new Date().toISOString(),
      } as const)

    if (!existing) seedData.paymentWebhookEvents.unshift(event as never)
    const row = seedData.paymentWebhookEvents.find(
      (e) => e.provider === input.provider && e.eventId === input.eventId,
    )!

    try {
      await this.dispatch(input.eventType, input.payload)
      row.processed = true
      row.processedAt = new Date().toISOString()
      row.errorMessage = null
      return { processed: true }
    } catch (error) {
      row.errorMessage = error instanceof Error ? error.message : 'Webhook processing failed'
      throw error
    }
  },

  verifySignature(provider: string, _payload: unknown, signature?: string): boolean {
    if (provider === 'mock') {
      return signature === 'mock_signature_ok'
    }
    // Real providers: HMAC with server-side webhook secret (never VITE_*)
    // Architecture placeholder — reject if no signature
    return Boolean(signature && signature.length > 8)
  },

  async dispatch(eventType: string, payload: Record<string, unknown>): Promise<void> {
    const paymentId = String(payload.paymentId ?? '')
    const payment = seedData.payments.find((p) => p.id === paymentId)
    if (!payment) {
      throw new AppError('Payment not found for webhook', { code: 'not_found', status: 404 })
    }

    switch (eventType) {
      case 'PAYMENT_SUCCESS': {
        payment.status = 'success'
        payment.paidAt = new Date().toISOString()
        payment.providerPaymentId =
          String(payload.providerPaymentId ?? payment.providerPaymentId ?? '')
        payment.updatedAt = payment.paidAt
        payment.failureReason = null

        seedData.auditLogs.unshift({
          id: `audit_${crypto.randomUUID()}`,
          userId: 'system',
          tenantId: payment.tenantId,
          businessId: null,
          action: AUDIT_ACTIONS.SUBSCRIPTION_CHANGED,
          entityType: 'payment',
          entityId: payment.id,
          metadata: { stage: 'payment_verified', eventType },
          timestamp: payment.paidAt,
          ipAddress: null,
        })

        if (payment.planId) {
          await subscriptionBillingService.activateFromVerifiedPayment({
            tenantId: payment.tenantId,
            planId: payment.planId as PlanId,
            paymentId: payment.id,
            providerSubscriptionId: payment.providerPaymentId,
          })
        }
        break
      }
      case 'PAYMENT_FAILED':
      case 'PAYMENT_CANCELLED': {
        payment.status = eventType === 'PAYMENT_CANCELLED' ? 'cancelled' : 'failed'
        payment.failureReason =
          eventType === 'PAYMENT_CANCELLED' ? 'Payment cancelled' : 'Payment failed'
        payment.updatedAt = new Date().toISOString()
        break
      }
      case 'SUBSCRIPTION_CANCELLED': {
        const sub = seedData.subscriptions.find((s) => s.tenantId === payment.tenantId)
        if (sub) {
          sub.cancelAtPeriodEnd = true
          sub.cancelledAt = new Date().toISOString()
          sub.updatedAt = sub.cancelledAt
        }
        break
      }
      case 'SUBSCRIPTION_PAUSED': {
        const sub = seedData.subscriptions.find((s) => s.tenantId === payment.tenantId)
        if (sub) {
          sub.status = 'paused'
          sub.updatedAt = new Date().toISOString()
        }
        break
      }
      case 'SUBSCRIPTION_RENEWED':
      case 'SUBSCRIPTION_ACTIVATED':
      case 'REFUND_CREATED': {
        if (eventType === 'REFUND_CREATED') {
          payment.status = 'refunded'
          payment.updatedAt = new Date().toISOString()
        }
        break
      }
      default:
        // Unknown events recorded but ignored
        break
    }
  },
}
