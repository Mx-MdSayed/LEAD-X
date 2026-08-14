import type {
  Invoice,
  OwnerCustomerBillingRow,
  Payment,
  PlatformBillingMetrics,
  ReconciliationIssue,
  Subscription,
  SubscriptionEvent,
  SubscriptionStatus,
} from '@/types'
import { AUDIT_ACTIONS, NOTIFICATION_TYPES } from '@/types'
import type { PlanId } from '@/config/plans'
import { getPlanById, normalizePlanId, planCatalog, PLAN_IDS } from '@/config/plans'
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

function nextInvoiceNumber(): string {
  ensureBillingArrays()
  if (seedData.invoiceSequence == null) seedData.invoiceSequence = 0
  seedData.invoiceSequence += 1
  const year = new Date().getFullYear()
  const seq = String(seedData.invoiceSequence).padStart(6, '0')
  return `LX-${year}-${seq}`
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
  const taxRate = billingAdminConfig.defaultTaxRate
  const subtotal = input.amount
  const taxAmount = taxRate != null ? Math.round(subtotal * taxRate) : 0
  const discountAmount = 0
  const totalAmount = subtotal + taxAmount - discountAmount
  const invoice: Invoice = {
    id: `inv_${crypto.randomUUID()}`,
    tenantId: input.tenantId,
    subscriptionId: input.subscriptionId,
    invoiceNumber: nextInvoiceNumber(),
    providerInvoiceId: null,
    amount: totalAmount,
    currency: plan.currency,
    status: input.status === 'issued' ? 'open' : input.status,
    planId: input.planId,
    billingPeriodStart: now,
    billingPeriodEnd: new Date(Date.now() + 30 * 86400000).toISOString(),
    issueDate: now,
    issuedAt: now,
    dueDate: now,
    dueAt: now,
    paidAt: input.status === 'paid' ? now : null,
    invoiceUrl: null,
    subtotal,
    taxAmount,
    discountAmount,
    totalAmount,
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
    const trialEnd = new Date(now.getTime() + plan.trialDurationDays * 86400000)
    const sub: Subscription = {
      id: `sub_${crypto.randomUUID()}`,
      tenantId,
      planId: 'trial',
      status: 'trialing',
      billingInterval: 'monthly',
      currency: plan.currency,
      amount: plan.monthlyPrice,
      startDate: now.toISOString(),
      provider: 'mock',
      paymentProvider: 'mock',
      providerCustomerId: `cus_${tenantId}`,
      providerSubscriptionId: null,
      currentPeriodStart: now.toISOString(),
      currentPeriodEnd: trialEnd.toISOString(),
      trialStart: now.toISOString(),
      trialEnd: trialEnd.toISOString(),
      cancelAtPeriodEnd: false,
      cancelledAt: null,
      planSnapshot: {
        planId: plan.id,
        code: plan.code,
        price: plan.monthlyPrice,
        limits: plan.limits,
      },
      pendingPlanId: null,
      externalSubscriptionId: null,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    }
    seedData.subscriptions.unshift(sub)
    if (!seedData.trialHistory) seedData.trialHistory = []
    seedData.trialHistory.unshift({
      id: `th_${crypto.randomUUID()}`,
      tenantId,
      userId,
      startedAt: now.toISOString(),
      endedAt: null,
      converted: false,
      paymentFingerprint: null,
      createdAt: now.toISOString(),
    })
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

    const plan = getPlanById(normalizePlanId(input.planId))
    const resolvedPlanId = plan.id
    let sub = seedData.subscriptions.find((s) => s.tenantId === input.tenantId)
    const now = new Date()
    const periodEnd = new Date(now.getTime() + 30 * 86400000)
    const oldPlan = sub?.planId ?? null
    const wasTrialing = sub?.status === 'trialing'

    if (!sub) {
      sub = {
        id: `sub_${crypto.randomUUID()}`,
        tenantId: input.tenantId,
        planId: resolvedPlanId,
        status: 'active',
        billingInterval: 'monthly',
        currency: plan.currency,
        amount: payment.amount,
        startDate: now.toISOString(),
        provider: payment.provider,
        paymentProvider: payment.provider,
        providerCustomerId: `cus_${input.tenantId}`,
        providerSubscriptionId: input.providerSubscriptionId ?? payment.providerPaymentId,
        currentPeriodStart: now.toISOString(),
        currentPeriodEnd: periodEnd.toISOString(),
        trialStart: null,
        trialEnd: null,
        cancelAtPeriodEnd: false,
        cancelledAt: null,
        planSnapshot: {
          planId: plan.id,
          code: plan.code,
          price: payment.amount,
          limits: plan.limits,
        },
        pendingPlanId: null,
        externalSubscriptionId: input.providerSubscriptionId ?? null,
        createdAt: now.toISOString(),
        updatedAt: now.toISOString(),
      }
      seedData.subscriptions.unshift(sub)
      recordEvent({
        tenantId: input.tenantId,
        subscriptionId: sub.id,
        eventType: 'subscription_created',
        newValue: resolvedPlanId,
      })
    } else {
      const eventType =
        oldPlan &&
        getPlanById(oldPlan).monthlyPrice < plan.monthlyPrice
          ? 'upgraded'
          : oldPlan && getPlanById(oldPlan).monthlyPrice > plan.monthlyPrice
            ? 'downgraded'
            : 'subscription_created'
      sub.planId = resolvedPlanId
      sub.status = 'active'
      sub.billingInterval = 'monthly'
      sub.currency = plan.currency
      sub.amount = payment.amount
      sub.provider = payment.provider
      sub.paymentProvider = payment.provider
      sub.providerSubscriptionId =
        input.providerSubscriptionId ?? payment.providerPaymentId
      sub.currentPeriodStart = now.toISOString()
      sub.currentPeriodEnd = periodEnd.toISOString()
      sub.cancelAtPeriodEnd = false
      sub.cancelledAt = null
      sub.pendingPlanId = null
      sub.planSnapshot = {
        planId: plan.id,
        code: plan.code,
        price: payment.amount,
        limits: plan.limits,
      }
      sub.updatedAt = now.toISOString()
      recordEvent({
        tenantId: input.tenantId,
        subscriptionId: sub.id,
        eventType,
        oldValue: oldPlan,
        newValue: resolvedPlanId,
      })
    }

    if (wasTrialing && seedData.trialHistory) {
      const hist = seedData.trialHistory.find(
        (t) => t.tenantId === input.tenantId && !t.converted,
      )
      if (hist) {
        hist.converted = true
        hist.endedAt = now.toISOString()
        hist.paymentFingerprint = payment.providerPaymentId
      }
    }

    payment.subscriptionId = sub.id
    payment.planId = resolvedPlanId
    const invoice = createInvoiceForPayment({
      tenantId: input.tenantId,
      subscriptionId: sub.id,
      planId: resolvedPlanId,
      amount: payment.amount,
      status: 'paid',
    })
    payment.invoiceId = invoice.id

    // Preserve historical charged amount via plan version snapshot
    seedData.planVersions.unshift({
      id: `pv_${crypto.randomUUID()}`,
      planId: resolvedPlanId,
      version: (seedData.planVersions.filter((v) => v.planId === resolvedPlanId).length || 0) + 1,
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

    // Notify — never claim tax invoice unless legally configured
    const owner = seedData.members.find(
      (m) => m.tenantId === input.tenantId && m.role === 'OWNER' && m.status === 'active',
    )
    if (owner) {
      const { notificationService } = await import('@/services/notifications/notificationService')
      await notificationService.create({
        tenantId: input.tenantId,
        userId: owner.userId,
        type: NOTIFICATION_TYPES.SUBSCRIPTION_ACTIVATED,
        title: 'Subscription activated',
        body: `Your ${plan.name} plan is active. Receipt ${invoice.invoiceNumber} is available in Billing.`,
        href: '/app/billing',
        metadata: { planId: resolvedPlanId, invoiceId: invoice.id },
      })
      await notificationService.create({
        tenantId: input.tenantId,
        userId: owner.userId,
        type: NOTIFICATION_TYPES.PAYMENT_SUCCESSFUL,
        title: 'Payment successful',
        body: `Payment of ₹${payment.amount} was successful.`,
        href: '/app/billing',
        metadata: { paymentId: payment.id },
      })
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
    checkoutPaymentId: string | null
    message: string
  }> {
    await delay(20)
    const ctx = requireAuthContext()
    requirePermission(ctx, 'subscription.manage')
    const sub = requireTenantSubscription(ctx.tenant.id)
    const resolved = normalizePlanId(planId)
    const current = getPlanById(sub.planId)
    const next = getPlanById(resolved)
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

    // Default: schedule downgrade at next billing period (no immediate paid change)
    sub.pendingPlanId = resolved
    sub.updatedAt = new Date().toISOString()
    audit(ctx, AUDIT_ACTIONS.SUBSCRIPTION_CHANGED, sub.id, {
      action: 'downgrade_scheduled',
      from: sub.planId,
      to: resolved,
      effectiveAt: sub.currentPeriodEnd,
      warning,
    })
    recordEvent({
      tenantId: ctx.tenant.id,
      subscriptionId: sub.id,
      eventType: 'downgraded',
      oldValue: sub.planId,
      newValue: resolved,
      metadata: { scheduled: true, effectiveAt: sub.currentPeriodEnd },
    })
    const { notificationService } = await import('@/services/notifications/notificationService')
    await notificationService.create({
      tenantId: ctx.tenant.id,
      userId: ctx.user.id,
      type: NOTIFICATION_TYPES.PLAN_DOWNGRADED,
      title: 'Plan downgrade scheduled',
      body: `Your plan will change to ${next.name} at the end of the current billing period.`,
      href: '/app/billing',
      metadata: { pendingPlanId: resolved },
    })
    return {
      warning,
      checkoutPaymentId: null,
      message: `Downgrade to ${next.name} scheduled for ${new Date(sub.currentPeriodEnd).toLocaleDateString()}.`,
    }
  },

  async cancel(options?: { immediately?: boolean }): Promise<Subscription> {
    await delay(15)
    const ctx = requireAuthContext()
    requirePermission(ctx, 'subscription.manage')
    const sub = requireTenantSubscription(ctx.tenant.id)
    normalizeSubscription(sub)
    const immediately = options?.immediately === true
    if (immediately) {
      sub.status = 'cancelled'
      sub.cancelAtPeriodEnd = false
      sub.cancelledAt = new Date().toISOString()
      sub.updatedAt = sub.cancelledAt
    } else {
      sub.cancelAtPeriodEnd = true
      sub.cancelledAt = new Date().toISOString()
      sub.updatedAt = sub.cancelledAt
    }
    recordEvent({
      tenantId: ctx.tenant.id,
      subscriptionId: sub.id,
      eventType: 'cancelled',
      oldValue: sub.status,
      newValue: immediately ? 'cancelled' : 'cancel_at_period_end',
    })
    audit(ctx, AUDIT_ACTIONS.SUBSCRIPTION_CANCELLED, sub.id, {
      action: immediately ? 'cancel_immediately' : 'cancel_at_period_end',
      endsAt: immediately ? sub.cancelledAt : sub.currentPeriodEnd,
    })
    const { notificationService } = await import('@/services/notifications/notificationService')
    await notificationService.create({
      tenantId: ctx.tenant.id,
      userId: ctx.user.id,
      type: NOTIFICATION_TYPES.CANCELLATION_CONFIRMED,
      title: 'Cancellation confirmed',
      body: immediately
        ? 'Your subscription has been cancelled.'
        : `Your subscription remains active until ${new Date(sub.currentPeriodEnd).toLocaleDateString()}.`,
      href: '/app/billing',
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
  async getPlatformMetrics(rangeDays = 30): Promise<PlatformBillingMetrics> {
    await delay(20)
    ensureBillingArrays()
    const ctx = requireAuthContext()
    if (!ctx.user.isSuperAdmin) {
      throw new AppError('Platform billing is restricted to owners', {
        code: 'forbidden',
        status: 403,
      })
    }

    const since = new Date(Date.now() - rangeDays * 86400000)
    const active = seedData.subscriptions.filter(
      (s) => s.status === 'active' || s.status === 'trialing',
    )
    const paid = seedData.subscriptions.filter((s) => s.status === 'active')
    const trial = seedData.subscriptions.filter((s) => s.status === 'trialing')
    const cancelled = seedData.subscriptions.filter(
      (s) => s.cancelAtPeriodEnd || s.status === 'cancelled' || s.status === 'expired',
    )
    const pastDue = seedData.subscriptions.filter((s) => s.status === 'past_due')
    const failedPayments = seedData.payments.filter((p) => p.status === 'failed').length
    const refunds = seedData.payments
      .filter((p) => p.status === 'refunded')
      .reduce((sum, p) => sum + p.amount, 0)

    // MRR from active recurring subscriptions only (not trial, not failed)
    let mrr = 0
    for (const s of paid) {
      const plan = getPlanById(s.planId)
      // Custom/enterprise negotiated amount when present; else catalog monthly price
      mrr +=
        plan.customPricing && s.amount != null ? s.amount : plan.monthlyPrice
    }
    const estimatedArr = mrr * 12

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
    const totalRevenue = seedData.payments
      .filter((p) => p.status === 'success')
      .reduce((sum, p) => sum + p.amount, 0)

    const eventsInRange = seedData.subscriptionEvents.filter(
      (e) => new Date(e.createdAt) >= since,
    )
    const newSubscriptionsThisPeriod = eventsInRange.filter(
      (e) => e.eventType === 'subscription_created',
    ).length
    const cancellationsThisPeriod = eventsInRange.filter(
      (e) => e.eventType === 'cancelled',
    ).length
    const upgradesThisPeriod = eventsInRange.filter((e) => e.eventType === 'upgraded').length
    const downgradesThisPeriod = eventsInRange.filter((e) => e.eventType === 'downgraded').length
    const renewalsThisPeriod = eventsInRange.filter((e) => e.eventType === 'renewed').length

    const trialsStarted = (seedData.trialHistory ?? []).length
    const trialsConverted = (seedData.trialHistory ?? []).filter((t) => t.converted).length
    const trialConversionRate =
      trialsStarted >= 5 ? Math.round((trialsConverted / trialsStarted) * 1000) / 10 : null

    const baseForChurn = paid.length + cancellationsThisPeriod
    const churnRate =
      baseForChurn >= 10
        ? Math.round((cancellationsThisPeriod / baseForChurn) * 1000) / 10
        : null

    const revenueByPlan = PLAN_IDS.map((planId) => {
      const plan = getPlanById(planId)
      const subscribers = seedData.subscriptions.filter(
        (s) =>
          normalizePlanId(s.planId) === planId &&
          (s.status === 'active' || (planId === 'trial' && s.status === 'trialing')),
      ).length
      const revenue =
        planId === 'trial'
          ? seedData.payments
              .filter((p) => p.status === 'success' && p.planId === 'trial')
              .reduce((s, p) => s + p.amount, 0)
          : seedData.subscriptions
              .filter((s) => normalizePlanId(s.planId) === planId && s.status === 'active')
              .reduce((s, sub) => s + (sub.amount ?? plan.monthlyPrice), 0)
      return {
        planId,
        code: plan.code,
        name: plan.name,
        subscribers,
        revenue,
        isTrial: planId === 'trial',
      }
    })

    return {
      mrr,
      estimatedArr,
      activeSubscribers: active.length,
      trialUsers: trial.length,
      paidUsers: paid.length,
      cancelledUsers: cancelled.length,
      churnedUsers: cancelled.length,
      pastDueUsers: pastDue.length,
      failedPayments,
      monthlyRevenue,
      totalRevenue,
      refunds,
      totalCustomers: seedData.tenants.length,
      newSubscriptionsThisPeriod,
      cancellationsThisPeriod,
      upgradesThisPeriod,
      downgradesThisPeriod,
      renewalsThisPeriod,
      trialConversionRate,
      churnRate,
      revenueByPlan,
    }
  },

  async listOwnerCustomers(): Promise<OwnerCustomerBillingRow[]> {
    await delay(20)
    const ctx = requireAuthContext()
    if (!ctx.user.isSuperAdmin) {
      throw new AppError('Owner access required', { code: 'forbidden', status: 403 })
    }
    return seedData.tenants.map((tenant) => {
      const ownerMember = seedData.members.find(
        (m) => m.tenantId === tenant.id && m.role === 'OWNER',
      )
      const user = seedData.users.find((u) => u.id === ownerMember?.userId)
      const sub = seedData.subscriptions.find((s) => s.tenantId === tenant.id)
      const plan = sub ? getPlanById(sub.planId) : null
      const lastPayment = seedData.payments
        .filter((p) => p.tenantId === tenant.id && p.status === 'success')
        .sort((a, b) => (b.paidAt ?? '').localeCompare(a.paidAt ?? ''))[0]
      const mrr =
        sub?.status === 'active' ? (sub.amount ?? plan?.monthlyPrice ?? 0) : 0
      return {
        tenantId: tenant.id,
        customerName: user?.fullName ?? tenant.name,
        email: user?.email ?? '',
        businessCount: seedData.businesses.filter(
          (b) => b.tenantId === tenant.id && b.status !== 'archived',
        ).length,
        campaignCount: seedData.campaigns.filter(
          (c) => c.tenantId === tenant.id && c.status !== 'archived',
        ).length,
        planId: sub ? normalizePlanId(sub.planId) : null,
        planName: plan?.name ?? null,
        status: sub?.status ?? null,
        subscriptionStart: sub?.startDate ?? sub?.createdAt ?? null,
        renewalDate: sub?.currentPeriodEnd ?? null,
        usageSummary: sub
          ? `${plan?.code ?? '—'} · ${sub.status}`
          : 'No subscription',
        mrr,
        lastPaymentAt: lastPayment?.paidAt ?? null,
      }
    })
  },

  async getReconciliationIssues(): Promise<ReconciliationIssue[]> {
    await delay(15)
    ensureBillingArrays()
    const ctx = requireAuthContext()
    if (!ctx.user.isSuperAdmin) {
      throw new AppError('Owner access required', { code: 'forbidden', status: 403 })
    }
    const issues: ReconciliationIssue[] = []
    const now = new Date().toISOString()
    for (const p of seedData.payments) {
      if (p.status === 'success' && !p.subscriptionId) {
        issues.push({
          flag: 'PAYMENT_WITHOUT_SUBSCRIPTION',
          entityId: p.id,
          tenantId: p.tenantId,
          message: 'Successful payment has no linked subscription.',
          createdAt: now,
        })
      }
    }
    for (const s of seedData.subscriptions) {
      if (s.status === 'active' && normalizePlanId(s.planId) !== 'trial') {
        const hasPayment = seedData.payments.some(
          (p) => p.subscriptionId === s.id && p.status === 'success',
        )
        if (!hasPayment) {
          issues.push({
            flag: 'SUBSCRIPTION_WITHOUT_PAYMENT',
            entityId: s.id,
            tenantId: s.tenantId,
            message: 'Active paid subscription has no successful payment record.',
            createdAt: now,
          })
        }
      }
    }
    for (const w of seedData.paymentWebhookEvents) {
      if (w.errorMessage) {
        issues.push({
          flag: 'WEBHOOK_PROCESSING_ERROR',
          entityId: w.id,
          tenantId: null,
          message: w.errorMessage,
          createdAt: w.createdAt,
        })
      }
    }
    return issues
  },

  async scheduleTrialReminders(now = new Date()): Promise<number> {
    ensureBillingArrays()
    let sent = 0
    const { notificationService } = await import('@/services/notifications/notificationService')
    for (const sub of seedData.subscriptions) {
      if (sub.status !== 'trialing' || !sub.trialEnd) continue
      const daysLeft = Math.ceil(
        (new Date(sub.trialEnd).getTime() - now.getTime()) / 86400000,
      )
      if (!(billingAdminConfig.trialReminderDays as readonly number[]).includes(daysLeft)) {
        continue
      }
      const owner = seedData.members.find(
        (m) => m.tenantId === sub.tenantId && m.role === 'OWNER' && m.status === 'active',
      )
      if (!owner) continue
      await notificationService.create({
        tenantId: sub.tenantId,
        userId: owner.userId,
        type: NOTIFICATION_TYPES.TRIAL_ENDING,
        title: 'Trial ending soon',
        body: `Your trial ends in ${daysLeft} day${daysLeft === 1 ? '' : 's'}. Choose a plan to keep access.`,
        href: '/pricing',
        metadata: { daysLeft, trialEnd: sub.trialEnd },
      })
      sent += 1
    }
    return sent
  },

  /** Admin plan configuration — does not rewrite historical invoices */
  async updatePlanConfig(
    planId: PlanId,
    patch: Partial<{
      monthlyPrice: number
      status: 'active' | 'inactive' | 'hidden'
      active: boolean
      periodCreditAllocation: number
      name: string
      dailyLeadLimit: number | null
      monthlyLeadLimit: number | null
      verificationLimit: number | null
      aiQualificationLimit: number | null
      featureFlags: Partial<(typeof planCatalog)[PlanId]['featureFlags']>
    }>,
  ) {
    const ctx = requireAuthContext()
    if (!ctx.user.isSuperAdmin) {
      throw new AppError('Only platform owners can configure plans', {
        code: 'forbidden',
        status: 403,
      })
    }
    const resolved = normalizePlanId(planId)
    const plan = planCatalog[resolved]
    const previousPrice = plan.monthlyPrice
    if (patch.monthlyPrice != null) plan.monthlyPrice = patch.monthlyPrice
    if (patch.status) plan.status = patch.status
    if (patch.active != null) {
      plan.active = patch.active
      if (!patch.active) plan.status = 'inactive'
    }
    if (patch.periodCreditAllocation != null) {
      plan.periodCreditAllocation = patch.periodCreditAllocation
    }
    if (patch.name) plan.name = patch.name
    if (patch.dailyLeadLimit !== undefined) plan.dailyLeadLimit = patch.dailyLeadLimit
    if (patch.monthlyLeadLimit !== undefined) plan.monthlyLeadLimit = patch.monthlyLeadLimit
    if (patch.verificationLimit !== undefined) plan.verificationLimit = patch.verificationLimit
    if (patch.aiQualificationLimit !== undefined) {
      plan.aiQualificationLimit = patch.aiQualificationLimit
    }
    if (patch.featureFlags) {
      plan.featureFlags = { ...plan.featureFlags, ...patch.featureFlags }
    }
    // Snapshot new version when price changes — existing subs keep planSnapshot
    if (patch.monthlyPrice != null && patch.monthlyPrice !== previousPrice) {
      if (!seedData.planVersions) seedData.planVersions = []
      seedData.planVersions.unshift({
        id: `pv_${crypto.randomUUID()}`,
        planId: resolved,
        version: seedData.planVersions.filter((v) => v.planId === resolved).length + 1,
        price: patch.monthlyPrice,
        currency: plan.currency,
        effectiveFrom: new Date().toISOString(),
        snapshot: { ...plan, previousPrice },
        createdAt: new Date().toISOString(),
      })
      audit(ctx, AUDIT_ACTIONS.ADMIN_PRICE_CHANGE, resolved, {
        previousPrice,
        monthlyPrice: patch.monthlyPrice,
      })
    }
    if (
      patch.dailyLeadLimit !== undefined ||
      patch.monthlyLeadLimit !== undefined ||
      patch.verificationLimit !== undefined ||
      patch.aiQualificationLimit !== undefined
    ) {
      audit(ctx, AUDIT_ACTIONS.ADMIN_LIMIT_CHANGE, resolved, { ...patch })
    }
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
    // past_due: grace period — restrict after grace
    if (sub.status === 'past_due') {
      const graceMs = billingAdminConfig.gracePeriodDays * 86400000
      const updated = new Date(sub.updatedAt).getTime()
      if (Date.now() - updated > graceMs) {
        throw new AppError('Payment past due. Update billing to continue.', {
          code: 'forbidden',
          status: 403,
        })
      }
    }
  },

  // Prompt 14 billingService aliases
  createCheckout(planId: PlanId) {
    return import('@/services/billing/billingCheckoutService').then((m) =>
      m.billingCheckoutService.startCheckout(normalizePlanId(planId)),
    )
  },
  verifyPayment(input: { paymentId: string; outcome?: 'success' | 'failed' | 'cancelled' }) {
    return import('@/services/billing/billingCheckoutService').then((m) =>
      m.billingCheckoutService.completeMockCheckout({
        paymentId: input.paymentId,
        outcome: input.outcome ?? 'success',
      }),
    )
  },
  activateSubscription(input: {
    tenantId: string
    planId: PlanId
    paymentId: string
    providerSubscriptionId?: string | null
  }) {
    return this.activateFromVerifiedPayment({
      ...input,
      planId: normalizePlanId(input.planId),
    })
  },
  cancelSubscription(options?: { immediately?: boolean }) {
    return this.cancel(options)
  },
  changePlan(planId: PlanId) {
    const resolved = normalizePlanId(planId)
    const sub = seedData.subscriptions.find(
      (s) => s.tenantId === requireAuthContext().tenant.id,
    )
    if (!sub) {
      return this.upgrade(resolved)
    }
    const current = getPlanById(sub.planId)
    const next = getPlanById(resolved)
    if (next.monthlyPrice > current.monthlyPrice) return this.upgrade(resolved)
    if (next.monthlyPrice < current.monthlyPrice) return this.downgrade(resolved)
    return this.upgrade(resolved)
  },
  getBillingHistory() {
    return Promise.all([this.listPayments(), this.listInvoices()]).then(
      ([payments, invoices]) => ({ payments, invoices }),
    )
  },
}

export type { SubscriptionStatus }
void env
void NOTIFICATION_TYPES
