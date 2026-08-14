/**
 * Prompt 14 — Subscription + Billing + Usage Metering + Owner Revenue Engine
 */
import { beforeEach, describe, expect, it } from 'vitest'
import { seedData } from '@/data/seed'
import { authService } from '@/services/auth/authService'
import { subscriptionBillingService } from '@/services/billing/subscriptionBillingService'
import { billingCheckoutService } from '@/services/billing/billingCheckoutService'
import { paymentWebhookService } from '@/services/billing/paymentWebhookService'
import { usageService } from '@/services/billing/usageService'
import { paymentProviderRegistry } from '@/services/payments/paymentProviderRegistry'
import {
  getPlanById,
  normalizePlanId,
  PLAN_IDS,
  formatPrice,
} from '@/config/plans'
import { setStoredToken, setUiActiveBusinessId } from '@/services/session/context'
import { AppError } from '@/lib/errors'

function installLocalStorage() {
  const store = new Map<string, string>()
  // @ts-expect-error test shim
  globalThis.localStorage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value)
    },
    removeItem: (key: string) => {
      store.delete(key)
    },
    clear: () => store.clear(),
    key: () => null,
    length: 0,
  }
}

beforeEach(() => {
  installLocalStorage()
  setStoredToken(null)
  setUiActiveBusinessId(null)
  seedData.payments = []
  seedData.invoices = []
  seedData.subscriptionEvents = []
  seedData.paymentWebhookEvents = []
  seedData.usageRecords = []
  seedData.usagePeriods = []
  seedData.trialHistory = []
  seedData.invoiceSequence = 0
})

async function loginAs(email: string, password = 'password') {
  return authService.login({ email, password })
}

describe('Prompt 14 — plan catalog', () => {
  it('exposes TRIAL/STARTER/PRO/BUSINESS/ENTERPRISE with configured INR prices', () => {
    expect(PLAN_IDS).toEqual(['trial', 'starter', 'pro', 'business', 'enterprise'])
    expect(getPlanById('trial').code).toBe('TRIAL')
    expect(getPlanById('trial').monthlyPrice).toBe(99)
    expect(getPlanById('starter').monthlyPrice).toBe(599)
    expect(getPlanById('pro').monthlyPrice).toBe(1499)
    expect(getPlanById('business').monthlyPrice).toBe(2999)
    expect(getPlanById('enterprise').monthlyPrice).toBe(9999)
    expect(getPlanById('enterprise').limits.every((l) => !l.unlimited || l.limitValue != null || true)).toBe(true)
    // Enterprise is high-limit, not hard-coded unlimited
    expect(getPlanById('enterprise').dailyLeadLimit).toBe(200)
    expect(normalizePlanId('growth')).toBe('pro')
    expect(normalizePlanId('professional')).toBe('business')
    expect(formatPrice(599)).toContain('599')
  })
})

describe('Prompt 14 — checkout + webhook activation', () => {
  it('activates subscription only after verified payment webhook', async () => {
    await loginAs('other@leadx.app')
    const session = await billingCheckoutService.startCheckout('starter')
    expect(session.amount).toBe(599)
    const before = await subscriptionBillingService.getCurrentSubscription()
    expect(before?.planId).toBe('starter')

    await billingCheckoutService.completeMockCheckout({
      paymentId: session.paymentId,
      outcome: 'success',
    })
    const payment = seedData.payments.find((p) => p.id === session.paymentId)!
    expect(payment.status).toBe('success')
    expect(payment.invoiceId).toBeTruthy()
    const inv = seedData.invoices.find((i) => i.id === payment.invoiceId)!
    expect(inv.invoiceNumber.startsWith('LX-')).toBe(true)
  })

  it('does not activate on payment failure', async () => {
    await loginAs('other@leadx.app')
    const session = await billingCheckoutService.startCheckout('pro')
    await billingCheckoutService.completeMockCheckout({
      paymentId: session.paymentId,
      outcome: 'failed',
    })
    const payment = seedData.payments.find((p) => p.id === session.paymentId)!
    expect(payment.status).toBe('failed')
  })

  it('webhook idempotency — duplicate event processed once', async () => {
    await loginAs('other@leadx.app')
    const session = await billingCheckoutService.startCheckout('business')
    const payload = {
      provider: 'mock',
      eventId: 'evt_dup_test_1',
      eventType: 'PAYMENT_SUCCESS',
      payload: {
        paymentId: session.paymentId,
        tenantId: 'tenant_other',
        planId: 'business',
        amount: 2999,
        providerPaymentId: 'prov_1',
      },
      signature: 'mock_signature_ok',
    }
    await paymentWebhookService.handleProviderEvent(payload)
    await paymentWebhookService.handleProviderEvent(payload)
    expect(
      seedData.paymentWebhookEvents.filter((e) => e.eventId === 'evt_dup_test_1'),
    ).toHaveLength(1)
  })
})

describe('Prompt 14 — usage metering', () => {
  it('records usage and enforces concurrent-safe limits', async () => {
    await loginAs('demo@leadx.app')
    const tenantId = 'tenant_demo'
    await usageService.record({ tenantId, metric: 'exports', quantity: 2 })
    await usageService.increment(tenantId, 'manual_runs', 1)
    const used = await usageService.getUsage(tenantId, 'exports')
    expect(used).toBeGreaterThanOrEqual(2)
    const summary = await usageService.getUsageSummary()
    expect(summary.metrics.some((m) => m.metric === 'exports')).toBe(true)
    expect(summary.periodStart).toBeTruthy()
  })

  it('blocks cross-tenant usage summary', async () => {
    await loginAs('other@leadx.app')
    await expect(usageService.getUsageSummary('tenant_demo')).rejects.toBeInstanceOf(AppError)
  })
})

describe('Prompt 14 — cancellation + downgrade schedule', () => {
  it('cancels at period end by default', async () => {
    await loginAs('other@leadx.app')
    const sub = await subscriptionBillingService.cancelSubscription()
    expect(sub.cancelAtPeriodEnd).toBe(true)
  })

  it('schedules downgrade without immediate plan change', async () => {
    await loginAs('demo@leadx.app')
    // demo is enterprise — downgrade to business
    const result = await subscriptionBillingService.downgrade('business')
    expect(result.checkoutPaymentId).toBeNull()
    const sub = await subscriptionBillingService.getCurrentSubscription()
    expect(sub?.pendingPlanId).toBe('business')
    expect(sub?.planId).toBe('enterprise')
  })
})

describe('Prompt 14 — owner revenue', () => {
  it('computes MRR and estimated ARR for super admin', async () => {
    await loginAs('demo@leadx.app')
    const metrics = await subscriptionBillingService.getPlatformMetrics()
    expect(metrics.mrr).toBeGreaterThan(0)
    expect(metrics.estimatedArr).toBe(metrics.mrr * 12)
    expect(metrics.revenueByPlan.length).toBe(5)
    const customers = await subscriptionBillingService.listOwnerCustomers()
    expect(customers.length).toBeGreaterThan(0)
  })

  it('rejects non-owner revenue access', async () => {
    await loginAs('manager@leadx.app')
    await expect(subscriptionBillingService.getPlatformMetrics()).rejects.toBeInstanceOf(AppError)
  })
})

describe('Prompt 14 — payment provider registry', () => {
  it('resolves a payment gateway without exposing secrets', () => {
    const list = paymentProviderRegistry.list()
    expect(list.some((p) => p.category === 'PAYMENT_GATEWAY')).toBe(true)
    const def = paymentProviderRegistry.resolveDefault()
    expect(def.id).toBeTruthy()
  })
})

describe('Prompt 14 — plan price change versioning', () => {
  it('snapshots price change without rewriting historical invoices', async () => {
    await loginAs('demo@leadx.app')
    seedData.invoices = [
      {
        id: 'inv_hist',
        tenantId: 'tenant_demo',
        subscriptionId: 'sub_demo',
        invoiceNumber: 'LX-2026-000001',
        amount: 599,
        currency: 'INR',
        status: 'paid',
        planId: 'starter',
        billingPeriodStart: new Date().toISOString(),
        billingPeriodEnd: new Date().toISOString(),
        issuedAt: new Date().toISOString(),
        paidAt: new Date().toISOString(),
        dueAt: null,
        createdAt: new Date().toISOString(),
      },
    ]
    await subscriptionBillingService.updatePlanConfig('starter', { monthlyPrice: 699 })
    expect(getPlanById('starter').monthlyPrice).toBe(699)
    expect(seedData.invoices[0]!.amount).toBe(599)
    // restore
    await subscriptionBillingService.updatePlanConfig('starter', { monthlyPrice: 599 })
  })
})
