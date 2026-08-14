import type {
  Invoice,
  Payment,
  PlatformBillingMetrics,
  Subscription,
  SubscriptionEvent,
  SubscriptionStatus,
} from '@/types'
import { AUDIT_ACTIONS } from '@/types'
import type { PlanId } from '@/config/plans'
import { getPlanById, planCatalog } from '@/config/plans'
import { billingAdminConfig } from '@/config/billing'
import { seedData } from '@/data/seed'
import { AppError } from '@/lib/errors'
import {
  delay,
  requireAuthContext,
  requirePermission,
} from '@/services/session/context'
import { creditService } from '@/services/credits/creditService'
import { planLimitService } from '@/services/limits/planLimitService'
import { env } from '@/config/env'

function ensureBillingArrays() {
  if (!seedData.payments) seedData.payments = []
  if (!seedData.invoices) seedData.invoices = []
  if (!seedData.subscriptionEvents) seedData.subscriptionEvents = []
  if (!seedData.paymentWebhookEvents) seedData.paymentWebhookEvents = []
  if (!seedData.planVersions) seedData.planVersions = []
  if (!seedData.usagePeriods) seedData.usagePeriods = []
  if (!seedData.usageRecords) seedData.usageRecords = []
}

function requireTenantSubscription(tenantId: string): Subscription {
  const sub = seedData.subscriptions.find((s) => s.tenantId === tenantId)
  if (!sub) {
    throw new AppError('Subscription not found', { code: 'not_found', status: 404 })
  }
  return sub
}

function recordEvent(input: {
  tenantId: string
  subscriptionId: string
  eventType: SubscriptionEvent['eventType']
  oldValue?: string | null
  newValue?: string | null
  metadata?: Record<string, unknown> | null
}) {
  ensureBillingArrays()
  seedData.subscriptionEvents.unshift({
    id: `sevt_${crypto.randomUUID()}`,
    tenantId: input.tenantId,
    subscriptionId: input.subscriptionId,
    eventType: input.eventType,
    oldValue: input.oldValue ?? null,
    newValue: input.newValue ?? null,
    metadata: input.metadata ?? null,
    createdAt: new Date().toISOString(),
  })
}

function audit(
  ctx: { user: { id: string }; tenant: { id: string } },
  action: string,
  entityId: string,
  metadata?: Record<string, unknown>,
) {
  seedData.auditLogs.unshift({
    id: `audit_${crypto.randomUUID()}`,
    userId: ctx.user.id,
    tenantId: ctx.tenant.id,
    businessId: null,
    action,
    entityType: 'subscription',
    entityId,
    metadata: metadata ?? null,
    timestamp: new Date().toISOString(),
    ipAddress: null,
  })
}

function normalizeSubscription(sub: Subscription): Subscription {
  if (!sub.billingInterval) sub.billingInterval = 'monthly'
  if (!sub.provider) sub.provider = 'mock'
  if (sub.providerCustomerId === undefined) sub.providerCustomerId = null
  if (sub.providerSubscriptionId === undefined) {
    sub.providerSubscriptionId = sub.externalSubscriptionId
  }
  if (sub.trialStart === undefined) sub.trialStart = null
  if (sub.trialEnd === undefined) sub.trialEnd = null
  if (sub.cancelledAt === undefined) sub.cancelledAt = null
  return sub
}

function createInvoiceForPayment(input: {
  tenantId: string
  subscriptionId: string
  planId: PlanId
  amount: number
  status: Invoice['status']
}): Invoice {
  ensureBillingArrays()
  const plan = getPlanById(input.planId)
  const now = new Date().toISOString()
  const invoice: Invoice = {
    id: `inv_${crypto.randomUUID()}`,
    tenantId: input.tenantId,
    subscriptionId: input.subscriptionId,
    invoiceNumber: `INV-${Date.now().toString().slice(-8)}`,
    amount: input.amount,
    currency: plan.currency,
    status: input.status,
    planId: input.planId,
    billingPeriodStart: now,
    billingPeriodEnd: new Date(Date.now() + 30 * 86400000).toISOString(),
    issuedAt: now,
    paidAt: input.status === 'paid' ? now : null,
    dueAt: now,
    createdAt: now,
  }
  seedData.invoices.unshift(invoice)
  return invoice
}

/**
 * Tenant subscription lifecycle — server-side only.
 * Never activates paid plans from frontend success callbacks alone.
 */
export const subscriptionBillingService = {
  async getCurrentSubscription(): Promise<Subscription | null> {
    await delay(10)
    const ctx = requireAuthContext()
    requirePermission(ctx, 'subscription.view')
    const sub = seedData.subscriptions.find((s) => s.tenantId === ctx.tenant.id)
    return sub ? normalizeSubscription(sub) : null
  },

  async createTrialSubscription(tenantId: string, userId: string): Promise<Subscription> {
    ensureBillingArrays()
    const existing = seedData.subscriptions.find(
      (s) =>
        s.tenantId === tenantId &&
        (s.status === 'active' || s.status === 'trialing' || s.status === 'past_due'),
    )
    if (existing) return normalizeSubscription(existing)

    const plan = getPlanById('trial')
    const now = new Date()
    const trialEnd = new Date(now.getTime() + plan.trialDays * 86400000)
    const sub: Subscription = {
      id: `sub_${crypto.randomUUID()}`,
      tenantId,
      planId: 'trial',
      status: 'trialing',
      billingInterval: 'monthly',
      provider: 'mock',
      providerCustomerId: `cus_${tenantId}`,
      providerSubscriptionId: null,
      currentPeriodStart: now.toISOString(),
      currentPeriodEnd: trialEnd.toISOString(),
      trialStart: now.toISOString(),
      trialEnd: trialEnd.toISOString(),
      cancelAtPeriodEnd: false,
      cancelledAt: null,
      externalSubscriptionId: null,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    }
    seedData.subscriptions.unshift(sub)
    recordEvent({
      tenantId,
      subscriptionId: sub.id,
      eventType: 'trial_started',
      newValue: 'trial',
    })
    await creditService.allocate({
      tenantId,
      amount: plan.periodCreditAllocation,
      description: 'Trial plan credit allocation',
      referenceType: 'subscription',
      referenceId: sub.id,
    })
    void userId
    return sub
  },

  /**
   * Activate paid plan after server-side payment verification.
   */
  async activateFromVerifiedPayment(input: {
    tenantId: string
    planId: PlanId
    paymentId: string
    providerSubscriptionId?: string | null
  }): Promise<Subscription> {
    ensureBillingArrays()
    const payment = seedData.payments.find((p) => p.id === input.paymentId)
    if (!payment || payment.tenantId !== input.tenantId) {
      throw new AppError('Payment not found', { code: 'not_found', status: 404 })
    }
    if (payment.status !== 'success') {
      throw new AppError('Payment is not verified as successful', {
        code: 'validation_failed',
        status: 400,
      })
    }

    const plan = getPlanById(input.planId)
    let sub = seedData.subscriptions.find((s) => s.tenantId === input.tenantId)
    const now = new Date()
    const periodEnd = new Date(now.getTime() + 30 * 86400000)
    const oldPlan = sub?.planId ?? null

    if (!sub) {
      sub = {
        id: `sub_${crypto.randomUUID()}`,
        tenantId: input.tenantId,
        planId: input.planId,
        status: 'active',
        billingInterval: 'monthly',
        provider: payment.provider,
        providerCustomerId: `cus_${input.tenantId}`,
        providerSubscriptionId: input.providerSubscriptionId ?? payment.providerPaymentId,
        currentPeriodStart: now.toISOString(),
        currentPeriodEnd: periodEnd.toISOString(),
        trialStart: null,
        trialEnd: null,
        cancelAtPeriodEnd: false,
        cancelledAt: null,
        externalSubscriptionId: input.providerSubscriptionId ?? null,
        createdAt: now.toISOString(),
        updatedAt: now.toISOString(),
      }
      seedData.subscriptions.unshift(sub)
      recordEvent({
        tenantId: input.tenantId,
        subscriptionId: sub.id,
        eventType: 'subscription_created',
        newValue: input.planId,
      })
    } else {
      const eventType =
        oldPlan &&
        getPlanById(oldPlan).monthlyPrice < plan.monthlyPrice
          ? 'upgraded'
          : oldPlan && getPlanById(oldPlan).monthlyPrice > plan.monthlyPrice
            ? 'downgraded'
            : 'subscription_created'
      sub.planId = input.planId
      sub.status = 'active'
      sub.billingInterval = 'monthly'
      sub.provider = payment.provider
      sub.providerSubscriptionId =
        input.providerSubscriptionId ?? payment.providerPaymentId
      sub.currentPeriodStart = now.toISOString()
      sub.currentPeriodEnd = periodEnd.toISOString()
      sub.cancelAtPeriodEnd = false
      sub.cancelledAt = null
      sub.updatedAt = now.toISOString()
      recordEvent({
        tenantId: input.tenantId,
        subscriptionId: sub.id,
        eventType,
        oldValue: oldPlan,
        newValue: input.planId,
      })
    }

    payment.subscriptionId = sub.id
    const invoice = createInvoiceForPayment({
      tenantId: input.tenantId,
      subscriptionId: sub.id,
      planId: input.planId,
      amount: payment.amount,
      status: 'paid',
    })
    payment.invoiceId = invoice.id

    // Preserve historical charged amount via plan version snapshot
    seedData.planVersions.unshift({
      id: `pv_${crypto.randomUUID()}`,
      planId: input.planId,
      version: (seedData.planVersions.filter((v) => v.planId === input.planId).length || 0) + 1,
      price: payment.amount,
      currency: payment.currency,
      effectiveFrom: now.toISOString(),
      snapshot: {
        name: plan.name,
        price: payment.amount,
        limits: plan.limits,
      },
      createdAt: now.toISOString(),
    })

    await creditService.allocate({
      tenantId: input.tenantId,
      amount: plan.periodCreditAllocation,
      description: `${plan.name} period credit allocation`,
      referenceType: 'subscription',
      referenceId: sub.id,
    })

    // Sync credit account monthly limit from plan
    const account = seedData.creditAccounts.find((a) => a.tenantId === input.tenantId)
    if (account) {
      account.monthlyLimit = plan.monthlyCreditLimit
      account.periodStart = sub.currentPeriodStart
      account.periodEnd = sub.currentPeriodEnd
    }

    return sub
  },

  async upgrade(planId: PlanId): Promise<{ checkoutPaymentId: string; message: string }> {
    await delay(20)
    const ctx = requireAuthContext()
    requirePermission(ctx, 'subscription.manage')
    const sub = requireTenantSubscription(ctx.tenant.id)
    normalizeSubscription(sub)
    const current = getPlanById(sub.planId)
    const next = getPlanById(planId)
    if (next.monthlyPrice <= current.monthlyPrice && planId !== sub.planId) {
      throw new AppError('Use downgrade for lower-priced plans', {
        code: 'validation_failed',
        status: 400,
      })
    }
    audit(ctx, AUDIT_ACTIONS.SUBSCRIPTION_CHANGED, sub.id, {
      action: 'upgrade_requested',
      from: sub.planId,
      to: planId,
    })
    // Checkout must complete + webhook verify before activation
    const { billingCheckoutService } = await import('@/services/billing/billingCheckoutService')
    const session = await billingCheckoutService.startCheckout(planId)
    return {
      checkoutPaymentId: session.paymentId,
      message: 'Complete payment to activate the upgrade. Subscription activates only after verification.',
    }
  },

  async downgrade(planId: PlanId): Promise<{
    warning: string | null
    checkoutPaymentId: string
  }> {
    await delay(20)
    const ctx = requireAuthContext()
    requirePermission(ctx, 'subscription.manage')
    const sub = requireTenantSubscription(ctx.tenant.id)
    const current = getPlanById(sub.planId)
    const next = getPlanById(planId)
    if (next.monthlyPrice >= current.monthlyPrice) {
      throw new AppError('Use upgrade for higher-priced plans', {
        code: 'validation_failed',
        status: 400,
      })
    }

    let warning: string | null = null
    const bizUsed = await planLimitService.getUsage(ctx.tenant.id, 'businesses')
    const campUsed = await planLimitService.getUsage(ctx.tenant.id, 'campaigns')
    const bizLimit = next.activeBusinessLimit
    const campLimit = next.activeCampaignLimit
    if (
      (bizLimit != null && bizUsed > bizLimit) ||
      (campLimit != null && campUsed > campLimit)
    ) {
      warning =
        'Your current usage exceeds the selected plan limits. Some features may become restricted after downgrade. Data will not be deleted.'
    }

    audit(ctx, AUDIT_ACTIONS.SUBSCRIPTION_CHANGED, sub.id, {
      action: 'downgrade_requested',
      from: sub.planId,
      to: planId,
      warning,
    })
    const { billingCheckoutService } = await import('@/services/billing/billingCheckoutService')
    const session = await billingCheckoutService.startCheckout(planId)
    return { warning, checkoutPaymentId: session.paymentId }
  },

  async cancel(): Promise<Subscription> {
    await delay(15)
    const ctx = requireAuthContext()
    requirePermission(ctx, 'subscription.manage')
    const sub = requireTenantSubscription(ctx.tenant.id)
    normalizeSubscription(sub)
    sub.cancelAtPeriodEnd = true
    sub.cancelledAt = new Date().toISOString()
    sub.updatedAt = sub.cancelledAt
    // Retain access until currentPeriodEnd
    recordEvent({
      tenantId: ctx.tenant.id,
      subscriptionId: sub.id,
      eventType: 'cancelled',
      oldValue: sub.status,
      newValue: 'cancel_at_period_end',
    })
    audit(ctx, AUDIT_ACTIONS.SUBSCRIPTION_CHANGED, sub.id, {
      action: 'cancel_at_period_end',
      endsAt: sub.currentPeriodEnd,
    })
    return sub
  },

  async pause(): Promise<Subscription> {
    await delay(15)
    const ctx = requireAuthContext()
    requirePermission(ctx, 'subscription.manage')
    const sub = requireTenantSubscription(ctx.tenant.id)
    sub.status = 'paused'
    sub.updatedAt = new Date().toISOString()
    recordEvent({
      tenantId: ctx.tenant.id,
      subscriptionId: sub.id,
      eventType: 'paused',
      newValue: 'paused',
    })
    return sub
  },

  async resume(): Promise<Subscription> {
    await delay(15)
    const ctx = requireAuthContext()
    requirePermission(ctx, 'subscription.manage')
    const sub = requireTenantSubscription(ctx.tenant.id)
    if (sub.status !== 'paused' && sub.status !== 'past_due') {
      throw new AppError('Subscription cannot be resumed from this status', {
        code: 'validation_failed',
        status: 400,
      })
    }
    sub.status = 'active'
    sub.updatedAt = new Date().toISOString()
    recordEvent({
      tenantId: ctx.tenant.id,
      subscriptionId: sub.id,
      eventType: 'resumed',
      newValue: 'active',
    })
    return sub
  },

  async expireDueTrials(now = new Date()): Promise<number> {
    ensureBillingArrays()
    let count = 0
    for (const sub of seedData.subscriptions) {
      normalizeSubscription(sub)
      if (sub.status === 'trialing' && sub.trialEnd && new Date(sub.trialEnd) < now) {
        sub.status = 'expired'
        sub.updatedAt = now.toISOString()
        recordEvent({
          tenantId: sub.tenantId,
          subscriptionId: sub.id,
          eventType: 'expired',
          oldValue: 'trialing',
          newValue: 'expired',
        })
        count += 1
      }
      if (
        sub.cancelAtPeriodEnd &&
        sub.status === 'active' &&
        new Date(sub.currentPeriodEnd) < now
      ) {
        sub.status = 'expired'
        sub.updatedAt = now.toISOString()
        recordEvent({
          tenantId: sub.tenantId,
          subscriptionId: sub.id,
          eventType: 'expired',
          oldValue: 'active',
          newValue: 'expired',
        })
        count += 1
      }
      // Grace period → expired
      if (sub.status === 'past_due') {
        const graceEnd =
          new Date(sub.currentPeriodEnd).getTime() +
          billingAdminConfig.gracePeriodDays * 86400000
        if (now.getTime() > graceEnd) {
          sub.status = 'expired'
          sub.updatedAt = now.toISOString()
          recordEvent({
            tenantId: sub.tenantId,
            subscriptionId: sub.id,
            eventType: 'expired',
            oldValue: 'past_due',
            newValue: 'expired',
          })
          count += 1
        }
      }
    }
    return count
  },

  async listPayments(): Promise<Payment[]> {
    await delay(10)
    ensureBillingArrays()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'subscription.view')
    return seedData.payments.filter((p) => p.tenantId === ctx.tenant.id)
  },

  async listInvoices(): Promise<Invoice[]> {
    await delay(10)
    ensureBillingArrays()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'subscription.view')
    return seedData.invoices.filter((i) => i.tenantId === ctx.tenant.id)
  },

  async listEvents(): Promise<SubscriptionEvent[]> {
    await delay(10)
    ensureBillingArrays()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'subscription.view')
    return seedData.subscriptionEvents.filter((e) => e.tenantId === ctx.tenant.id)
  },

  async getBannerState(): Promise<{
    tone: 'info' | 'success' | 'warning' | 'danger'
    message: string
  } | null> {
    await delay(5)
    const ctx = requireAuthContext()
    const sub = seedData.subscriptions.find((s) => s.tenantId === ctx.tenant.id)
    if (!sub) return { tone: 'warning', message: 'No subscription found.' }
    normalizeSubscription(sub)
    const plan = getPlanById(sub.planId)
    if (sub.status === 'trialing' && sub.trialEnd) {
      const days = Math.max(
        0,
        Math.ceil((new Date(sub.trialEnd).getTime() - Date.now()) / 86400000),
      )
      return { tone: 'info', message: `Trial — ${days} day${days === 1 ? '' : 's'} remaining` }
    }
    if (sub.status === 'active') {
      if (sub.cancelAtPeriodEnd) {
        return {
          tone: 'warning',
          message: `Subscription ends on ${new Date(sub.currentPeriodEnd).toLocaleDateString()}`,
        }
      }
      return { tone: 'success', message: `${plan.name} Plan` }
    }
    if (sub.status === 'past_due') {
      return { tone: 'danger', message: 'Payment issue — update billing' }
    }
    if (sub.status === 'expired') {
      return { tone: 'danger', message: 'Your subscription has expired.' }
    }
    if (sub.status === 'cancelled') {
      return {
        tone: 'warning',
        message: `Subscription ends on ${new Date(sub.currentPeriodEnd).toLocaleDateString()}`,
      }
    }
    if (sub.status === 'paused') {
      return { tone: 'warning', message: 'Subscription paused' }
    }
    return null
  },

  /** Platform owner only */
  async getPlatformMetrics(): Promise<PlatformBillingMetrics> {
    await delay(20)
    ensureBillingArrays()
    const ctx = requireAuthContext()
    if (!ctx.user.isSuperAdmin) {
      throw new AppError('Platform billing is restricted to owners', {
        code: 'forbidden',
        status: 403,
      })
    }

    const active = seedData.subscriptions.filter(
      (s) => s.status === 'active' || s.status === 'trialing',
    )
    const paid = seedData.subscriptions.filter((s) => s.status === 'active')
    const trial = seedData.subscriptions.filter((s) => s.status === 'trialing')
    const cancelled = seedData.subscriptions.filter(
      (s) => s.cancelAtPeriodEnd || s.status === 'cancelled' || s.status === 'expired',
    )
    const failedPayments = seedData.payments.filter((p) => p.status === 'failed').length
    const refunds = seedData.payments
      .filter((p) => p.status === 'refunded')
      .reduce((sum, p) => sum + p.amount, 0)

    // MRR from active recurring subscriptions only (not one-time, not trial)
    let mrr = 0
    for (const s of paid) {
      mrr += getPlanById(s.planId).monthlyPrice
    }

    const monthStart = new Date()
    monthStart.setDate(1)
    monthStart.setHours(0, 0, 0, 0)
    const monthlyRevenue = seedData.payments
      .filter(
        (p) =>
          p.status === 'success' &&
          p.paidAt &&
          new Date(p.paidAt) >= monthStart,
      )
      .reduce((sum, p) => sum + p.amount, 0)

    const newSubscriptionsThisPeriod = seedData.subscriptionEvents.filter(
      (e) =>
        e.eventType === 'subscription_created' &&
        new Date(e.createdAt) >= monthStart,
    ).length
    const cancellationsThisPeriod = seedData.subscriptionEvents.filter(
      (e) => e.eventType === 'cancelled' && new Date(e.createdAt) >= monthStart,
    ).length

    return {
      mrr,
      activeSubscribers: active.length,
      trialUsers: trial.length,
      paidUsers: paid.length,
      cancelledUsers: cancelled.length,
      failedPayments,
      monthlyRevenue,
      refunds,
      totalCustomers: seedData.tenants.length,
      newSubscriptionsThisPeriod,
      cancellationsThisPeriod,
    }
  },

  /** Admin plan configuration foundation */
  async updatePlanConfig(
    planId: PlanId,
    patch: Partial<{
      monthlyPrice: number
      status: 'active' | 'inactive' | 'hidden'
      periodCreditAllocation: number
      name: string
    }>,
  ) {
    const ctx = requireAuthContext()
    if (!ctx.user.isSuperAdmin) {
      throw new AppError('Only platform owners can configure plans', {
        code: 'forbidden',
        status: 403,
      })
    }
    const plan = planCatalog[planId]
    if (patch.monthlyPrice != null) plan.monthlyPrice = patch.monthlyPrice
    if (patch.status) plan.status = patch.status
    if (patch.periodCreditAllocation != null) {
      plan.periodCreditAllocation = patch.periodCreditAllocation
    }
    if (patch.name) plan.name = patch.name
    return plan
  },

  assertSubscriptionAllowsBillableOps(tenantId: string): void {
    const sub = seedData.subscriptions.find((s) => s.tenantId === tenantId)
    if (!sub) {
      throw new AppError('No active subscription.', {
        code: 'forbidden',
        status: 403,
      })
    }
    normalizeSubscription(sub)
    if (sub.status === 'expired' || sub.status === 'cancelled') {
      throw new AppError(
        'Your subscription has expired. Renew to continue discovery, verification, and AI qualification.',
        { code: 'forbidden', status: 403 },
      )
    }
    if (sub.status === 'paused') {
      throw new AppError('Subscription is paused.', {
        code: 'forbidden',
        status: 403,
      })
    }
  },
}

export type { SubscriptionStatus }
void env
