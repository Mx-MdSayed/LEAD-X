import type { PlanId } from '@/config/plans'
import { getPlanById, normalizePlanId } from '@/config/plans'
import { env } from '@/config/env'
import { billingAdminConfig } from '@/config/billing'
import { seedData } from '@/data/seed'
import { AppError } from '@/lib/errors'
import {
  delay,
  requireAuthContext,
  requirePermission,
} from '@/services/session/context'
import { AUDIT_ACTIONS } from '@/types'
import type { Payment } from '@/types'
import { paymentProviderRegistry } from '@/services/payments/paymentProviderRegistry'
import type { ExtendedPaymentProvider } from '@/services/payments/types'
import { paymentWebhookService } from './paymentWebhookService'
import { subscriptionBillingService } from './subscriptionBillingService'

function ensurePayments() {
  if (!seedData.payments) seedData.payments = []
}

function createProvider(): ExtendedPaymentProvider {
  if (env.appEnv === 'production' && env.paymentProvider === 'mock') {
    throw new AppError('Mock payment provider is not allowed in production.', {
      code: 'validation_failed',
      status: 500,
    })
  }
  const registered = paymentProviderRegistry.resolveDefault()
  return registered.provider as ExtendedPaymentProvider
}

/**
 * Checkout orchestration.
 * Activation happens only after provider verification / webhook — never from UI alone.
 */
export const billingCheckoutService = {
  async startCheckout(planId: PlanId): Promise<{
    paymentId: string
    checkoutId: string
    checkoutUrl: string
    amount: number
    currency: string
    planId: PlanId
    status: 'pending'
  }> {
    await delay(20)
    ensurePayments()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'subscription.manage')
    const resolvedPlanId = normalizePlanId(planId)
    const plan = getPlanById(resolvedPlanId)
    if (plan.status !== 'active' || !plan.active) {
      throw new AppError('Plan is not available', { code: 'validation_failed', status: 400 })
    }
    if (resolvedPlanId === 'trial') {
      throw new AppError('Trial is created at registration — choose a paid plan to convert.', {
        code: 'validation_failed',
        status: 400,
      })
    }

    const provider = createProvider()
    const customer = await provider.createCustomer({
      tenantId: ctx.tenant.id,
      email: ctx.user.email,
      name: ctx.user.fullName,
    })

    const amount = plan.monthlyPrice
    const payment: Payment = {
      id: `pay_${crypto.randomUUID()}`,
      tenantId: ctx.tenant.id,
      subscriptionId: null,
      amount,
      currency: plan.currency,
      status: 'pending',
      provider: paymentProviderRegistry.resolveDefault().id,
      providerPaymentId: null,
      providerOrderId: null,
      invoiceId: null,
      planId: resolvedPlanId,
      paymentType: 'subscription',
      paidAt: null,
      failureReason: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }
    seedData.payments.unshift(payment)

    const created = await provider.createPayment({
      tenantId: ctx.tenant.id,
      amount,
      currency: plan.currency,
      planId: resolvedPlanId,
      customerId: customer.id,
      metadata: { paymentId: payment.id },
    })
    payment.providerPaymentId = created.providerPaymentId

    const checkout = await provider.createCheckout({
      tenantId: ctx.tenant.id,
      planId: resolvedPlanId,
      successUrl: `/checkout/${resolvedPlanId}/result?paymentId=${payment.id}`,
      cancelUrl: `/checkout/${resolvedPlanId}?cancelled=1`,
    })

    seedData.auditLogs.unshift({
      id: `audit_${crypto.randomUUID()}`,
      userId: ctx.user.id,
      tenantId: ctx.tenant.id,
      businessId: null,
      action: AUDIT_ACTIONS.CHECKOUT_STARTED,
      entityType: 'payment',
      entityId: payment.id,
      metadata: { stage: 'checkout_started', planId: resolvedPlanId, amount },
      timestamp: new Date().toISOString(),
      ipAddress: null,
    })
    seedData.auditLogs.unshift({
      id: `audit_${crypto.randomUUID()}`,
      userId: ctx.user.id,
      tenantId: ctx.tenant.id,
      businessId: null,
      action: AUDIT_ACTIONS.PAYMENT_CREATED,
      entityType: 'payment',
      entityId: payment.id,
      metadata: { planId: resolvedPlanId, amount, provider: payment.provider },
      timestamp: new Date().toISOString(),
      ipAddress: null,
    })

    return {
      paymentId: payment.id,
      checkoutId: checkout.id,
      checkoutUrl: checkout.url,
      amount,
      currency: plan.currency,
      planId: resolvedPlanId,
      status: 'pending',
    }
  },

  /**
   * Simulate provider callback in development via MockPaymentProvider.
   * Still requires server verification — does not trust client "success" alone.
   */
  async completeMockCheckout(input: {
    paymentId: string
    outcome: 'success' | 'failed' | 'cancelled'
  }): Promise<{ payment: Payment; subscriptionActivated: boolean }> {
    await delay(30)
    ensurePayments()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'subscription.manage')

    if (env.appEnv === 'production' || !billingAdminConfig.allowMockPayments) {
      throw new AppError('Mock checkout completion is disabled.', {
        code: 'forbidden',
        status: 403,
      })
    }

    const payment = seedData.payments.find((p) => p.id === input.paymentId)
    if (!payment || payment.tenantId !== ctx.tenant.id) {
      throw new AppError('Payment not found', { code: 'not_found', status: 404 })
    }
    if (payment.status !== 'pending') {
      return { payment, subscriptionActivated: payment.status === 'success' }
    }

    const provider = createProvider()
    const verified = await provider.verifyPayment({
      providerPaymentId: payment.providerPaymentId ?? payment.id,
      outcome: input.outcome,
    })

    // Prefer webhook path for activation (idempotent)
    await paymentWebhookService.handleProviderEvent({
      provider: payment.provider,
      eventId: `evt_${payment.id}_${input.outcome}`,
      eventType:
        input.outcome === 'success'
          ? 'PAYMENT_SUCCESS'
          : input.outcome === 'failed'
            ? 'PAYMENT_FAILED'
            : 'PAYMENT_CANCELLED',
      payload: {
        paymentId: payment.id,
        tenantId: payment.tenantId,
        planId: payment.planId,
        amount: payment.amount,
        providerPaymentId: verified.providerPaymentId,
      },
      signature: 'mock_signature_ok',
    })

    const refreshed = seedData.payments.find((p) => p.id === payment.id)!
    return {
      payment: refreshed,
      subscriptionActivated: refreshed.status === 'success',
    }
  },

  async getPayment(paymentId: string): Promise<Payment> {
    await delay(10)
    ensurePayments()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'subscription.view')
    const payment = seedData.payments.find((p) => p.id === paymentId)
    if (!payment || (payment.tenantId !== ctx.tenant.id && !ctx.user.isSuperAdmin)) {
      throw new AppError('Payment not found', { code: 'not_found', status: 404 })
    }
    return payment
  },

  async getCheckoutStatus(paymentId: string): Promise<{
    payment: Payment
    subscriptionActive: boolean
    message: string
  }> {
    const payment = await this.getPayment(paymentId)
    if (payment.status === 'pending') {
      return {
        payment,
        subscriptionActive: false,
        message: 'Payment verification is in progress.',
      }
    }
    if (payment.status === 'success') {
      const sub = await subscriptionBillingService.getCurrentSubscription()
      return {
        payment,
        subscriptionActive: sub?.status === 'active',
        message:
          sub?.status === 'active'
            ? 'Payment Successful'
            : 'Payment verified — subscription activation in progress.',
      }
    }
    return {
      payment,
      subscriptionActive: false,
      message: payment.failureReason ?? 'Payment Failed',
    }
  },
}
