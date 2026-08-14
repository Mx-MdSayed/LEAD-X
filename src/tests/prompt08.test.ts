/**
 * Prompt 08 — Subscription, plans, credits, SaaS billing foundation.
 */

import { beforeEach, describe, expect, it } from 'vitest'
import { seedData } from '@/data/seed'
import { authService } from '@/services/auth/authService'
import { creditService } from '@/services/credits/creditService'
import { planLimitService } from '@/services/limits/planLimitService'
import { subscriptionBillingService } from '@/services/billing/subscriptionBillingService'
import { billingCheckoutService } from '@/services/billing/billingCheckoutService'
import { paymentWebhookService } from '@/services/billing/paymentWebhookService'
import { getPlanById, planCatalog } from '@/config/plans'
import { getCreditCost } from '@/config/billing'
import { setStoredToken, setUiActiveBusinessId } from '@/services/session/context'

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
  creditService.reset()
  seedData.payments = []
  seedData.invoices = []
  seedData.subscriptionEvents = []
  seedData.paymentWebhookEvents = []
  seedData.creditTransactions = []
  // reset demo credit account
  const account = seedData.creditAccounts.find((a) => a.tenantId === 'tenant_demo')
  if (account) {
    account.balance = 458
    account.reserved = 0
    account.remainingCredits = 458
    account.usedCredits = 42
  }
  const sub = seedData.subscriptions.find((s) => s.id === 'sub_demo')
  if (sub) {
    sub.planId = 'enterprise'
    sub.status = 'active'
    sub.cancelAtPeriodEnd = false
    sub.cancelledAt = null
  }
})

async function loginAs(email: string, password = 'password') {
  return authService.login({ email, password })
}

describe('Prompt 08 — plans', () => {
  it('exposes configurable trial/starter/growth/pro/enterprise prices', () => {
    expect(getPlanById('trial').monthlyPrice).toBe(99)
    expect(getPlanById('trial').code).toBe('TRIAL_99')
    expect(getPlanById('starter').monthlyPrice).toBe(599)
    expect(getPlanById('growth').monthlyPrice).toBe(1499)
    expect(getPlanById('professional').monthlyPrice).toBe(2999)
    expect(getPlanById('professional').name).toBe('Pro')
    expect(getPlanById('enterprise').monthlyPrice).toBe(9999)
    expect(getPlanById('enterprise').activeCampaignLimit).toBeNull()
  })

  it('allows admin plan price updates without hard-coding', async () => {
    await loginAs('demo@leadx.app')
    const previous = planCatalog.starter.monthlyPrice
    await subscriptionBillingService.updatePlanConfig('starter', { monthlyPrice: 699 })
    expect(getPlanById('starter').monthlyPrice).toBe(699)
    planCatalog.starter.monthlyPrice = previous
  })
})

describe('Prompt 08 — credits', () => {
  it('reserves, consumes, and never goes negative', async () => {
    await loginAs('demo@leadx.app')
    const before = await creditService.getBalance('tenant_demo')
    const reservationId = `res_${crypto.randomUUID()}`
    await creditService.reserve({
      tenantId: 'tenant_demo',
      amount: 20,
      reservationId,
      description: 'Test reservation',
    })
    const mid = await creditService.getBalance('tenant_demo')
    expect(mid.reserved).toBe(before.reserved + 20)
    expect(mid.available).toBe(before.available - 20)
    await creditService.consume({ reservationId, amount: 15, description: 'Test consume' })
    const after = await creditService.getBalance('tenant_demo')
    expect(after.balance).toBe(before.balance - 15)
    expect(after.balance).toBeGreaterThanOrEqual(0)
  })

  it('releases reservation on failure path', async () => {
    await loginAs('demo@leadx.app')
    const before = await creditService.getBalance('tenant_demo')
    const reservationId = `res_${crypto.randomUUID()}`
    await creditService.reserve({
      tenantId: 'tenant_demo',
      amount: 10,
      reservationId,
    })
    await creditService.release(reservationId)
    const after = await creditService.getBalance('tenant_demo')
    expect(after.available).toBe(before.available)
  })

  it('uses configurable credit costs', () => {
    expect(getCreditCost('lead_discovery')).toBe(5)
    expect(getCreditCost('ai_qualification')).toBe(1)
  })

  it('blocks insufficient balance', async () => {
    await loginAs('demo@leadx.app')
    const account = seedData.creditAccounts.find((a) => a.tenantId === 'tenant_demo')!
    account.balance = 2
    account.reserved = 0
    const check = await creditService.canReserve('tenant_demo', 10)
    expect(check.allowed).toBe(false)
  })
})

describe('Prompt 08 — payments + webhooks', () => {
  it('does not activate subscription from pending payment alone', async () => {
    await loginAs('demo@leadx.app')
    const session = await billingCheckoutService.startCheckout('growth')
    expect(session.status).toBe('pending')
    const payment = await billingCheckoutService.getPayment(session.paymentId)
    expect(payment.status).toBe('pending')
    const sub = await subscriptionBillingService.getCurrentSubscription()
    expect(sub?.planId).toBe('enterprise')
  })

  it('activates subscription only after verified webhook success', async () => {
    await loginAs('demo@leadx.app')
    const session = await billingCheckoutService.startCheckout('growth')
    const result = await billingCheckoutService.completeMockCheckout({
      paymentId: session.paymentId,
      outcome: 'success',
    })
    expect(result.payment.status).toBe('success')
    expect(result.subscriptionActivated).toBe(true)
    const sub = await subscriptionBillingService.getCurrentSubscription()
    expect(sub?.planId).toBe('growth')
    expect(sub?.status).toBe('active')
  })

  it('handles failed payment without activating', async () => {
    await loginAs('demo@leadx.app')
    seedData.subscriptions.find((s) => s.id === 'sub_demo')!.planId = 'enterprise'
    const session = await billingCheckoutService.startCheckout('starter')
    const result = await billingCheckoutService.completeMockCheckout({
      paymentId: session.paymentId,
      outcome: 'failed',
    })
    expect(result.payment.status).toBe('failed')
    expect(result.subscriptionActivated).toBe(false)
  })

  it('is idempotent for duplicate webhooks', async () => {
    await loginAs('demo@leadx.app')
    const session = await billingCheckoutService.startCheckout('professional')
    const payload = {
      paymentId: session.paymentId,
      tenantId: 'tenant_demo',
      planId: 'professional',
      amount: 2999,
      providerPaymentId: 'mock_x',
    }
    const first = await paymentWebhookService.handleProviderEvent({
      provider: 'mock',
      eventId: 'evt_dup_1',
      eventType: 'PAYMENT_SUCCESS',
      payload,
      signature: 'mock_signature_ok',
    })
    const second = await paymentWebhookService.handleProviderEvent({
      provider: 'mock',
      eventId: 'evt_dup_1',
      eventType: 'PAYMENT_SUCCESS',
      payload,
      signature: 'mock_signature_ok',
    })
    expect(first.processed).toBe(true)
    expect(second.duplicate).toBe(true)
  })

  it('rejects invalid webhook signatures', async () => {
    await expect(
      paymentWebhookService.handleProviderEvent({
        provider: 'mock',
        eventId: 'evt_bad',
        eventType: 'PAYMENT_SUCCESS',
        payload: {},
        signature: 'bad',
      }),
    ).rejects.toThrow(/signature/i)
  })
})

describe('Prompt 08 — subscription lifecycle', () => {
  it('cancels at period end without immediate deletion', async () => {
    await loginAs('demo@leadx.app')
    const sub = await subscriptionBillingService.cancel()
    expect(sub.cancelAtPeriodEnd).toBe(true)
    expect(sub.status).toBe('active')
  })

  it('expires due trials', async () => {
    await loginAs('demo@leadx.app')
    const sub = seedData.subscriptions.find((s) => s.id === 'sub_demo')!
    sub.status = 'trialing'
    sub.trialEnd = new Date(Date.now() - 1000).toISOString()
    const count = await subscriptionBillingService.expireDueTrials(new Date())
    expect(count).toBeGreaterThanOrEqual(1)
    expect(sub.status).toBe('expired')
  })

  it('computes MRR for platform owner only', async () => {
    await loginAs('demo@leadx.app')
    // ensure active paid
    seedData.subscriptions.find((s) => s.id === 'sub_demo')!.status = 'active'
    seedData.subscriptions.find((s) => s.id === 'sub_demo')!.planId = 'growth'
    seedData.subscriptions.find((s) => s.id === 'sub_other')!.status = 'active'
    seedData.subscriptions.find((s) => s.id === 'sub_other')!.planId = 'starter'
    const metrics = await subscriptionBillingService.getPlatformMetrics()
    expect(metrics.mrr).toBe(1499 + 599)
  })

  it('blocks non-owner from platform metrics', async () => {
    await loginAs('manager@leadx.app')
    await expect(subscriptionBillingService.getPlatformMetrics()).rejects.toThrow()
  })
})

describe('Prompt 08 — limits + security', () => {
  it('enforces campaign limits from plan config', async () => {
    await loginAs('other@leadx.app')
    const result = await planLimitService.canUseFeature('tenant_other', 'campaigns')
    // starter allows 3; seed has 0 active on other tenant typically
    expect(result.allowed).toBe(true)
  })

  it('blocks cross-tenant payment access', async () => {
    await loginAs('demo@leadx.app')
    const session = await billingCheckoutService.startCheckout('growth')
    await loginAs('other@leadx.app')
    await expect(billingCheckoutService.getPayment(session.paymentId)).rejects.toThrow()
  })
})
