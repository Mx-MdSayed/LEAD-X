import type {
  CreditAccount,
  CreditTransaction,
  CreditTransactionType,
} from '@/types'
import { seedData } from '@/data/seed'
import { AppError } from '@/lib/errors'
import { billingAdminConfig } from '@/config/billing'
import {
  delay,
  requireAuthContext,
  requirePermission,
} from '@/services/session/context'
import { AUDIT_ACTIONS } from '@/types'

const reservations = new Map<
  string,
  { tenantId: string; amount: number; accountId: string }
>()

function ensureAccount(tenantId: string): CreditAccount {
  let account = seedData.creditAccounts.find((a) => a.tenantId === tenantId)
  if (!account) {
    const now = new Date().toISOString()
    account = {
      id: `credits_${crypto.randomUUID()}`,
      tenantId,
      balance: 0,
      reserved: 0,
      monthlyLimit: null,
      usedCredits: 0,
      remainingCredits: 0,
      periodStart: now,
      periodEnd: new Date(Date.now() + 30 * 86400000).toISOString(),
      createdAt: now,
      updatedAt: now,
    }
    seedData.creditAccounts.push(account)
  }
  if (account.reserved == null) account.reserved = 0
  if (account.balance == null) {
    account.balance = (account.remainingCredits ?? 0) + account.reserved
  }
  // Legacy callers/tests may mutate remainingCredits only — keep balance aligned.
  if (
    account.remainingCredits != null &&
    account.remainingCredits < Math.max(0, account.balance - account.reserved)
  ) {
    account.balance = account.remainingCredits + account.reserved
  }
  return account
}

function appendLedger(input: {
  account: CreditAccount
  type: CreditTransactionType
  amount: number
  balanceBefore: number
  balanceAfter: number
  description: string
  referenceType?: string | null
  referenceId?: string | null
  createdBy?: string | null
  campaignId?: string | null
  businessId?: string | null
  metadata?: Record<string, unknown> | null
}): CreditTransaction {
  const businessId =
    input.businessId ??
    (input.campaignId
      ? seedData.campaigns.find((c) => c.id === input.campaignId)?.businessId ?? null
      : null)
  const tx: CreditTransaction = {
    id: `ctx_${crypto.randomUUID()}`,
    tenantId: input.account.tenantId,
    creditAccountId: input.account.id,
    type: input.type,
    amount: input.amount,
    balanceBefore: input.balanceBefore,
    balanceAfter: input.balanceAfter,
    referenceType: input.referenceType ?? null,
    referenceId: input.referenceId ?? null,
    description: input.description,
    campaignId: input.campaignId ?? null,
    businessId,
    metadata: input.metadata ?? null,
    createdBy: input.createdBy ?? null,
    createdAt: new Date().toISOString(),
  }
  seedData.creditTransactions.unshift(tx)
  return tx
}

function syncRemaining(account: CreditAccount) {
  account.remainingCredits = Math.max(0, account.balance - account.reserved)
  account.updatedAt = new Date().toISOString()
}

/**
 * Append-only credit ledger with reservation.
 * Never charges for viewing/filtering/sorting leads.
 */
export const creditService = {
  async getBalance(tenantId?: string): Promise<{
    balance: number
    reserved: number
    available: number
  }> {
    await delay(10)
    const ctx = requireAuthContext()
    const tid = tenantId ?? ctx.tenant.id
    if (tid !== ctx.tenant.id && !ctx.user.isSuperAdmin) {
      throw new AppError('Forbidden', { code: 'forbidden', status: 403 })
    }
    const account = ensureAccount(tid)
    return {
      balance: account.balance,
      reserved: account.reserved,
      available: Math.max(0, account.balance - account.reserved),
    }
  },

  async canReserve(
    tenantId: string,
    amount: number,
  ): Promise<{ allowed: boolean; available: number; reason?: string }> {
    const account = ensureAccount(tenantId)
    const fromBalance = Math.max(0, account.balance - account.reserved)
    const available =
      account.remainingCredits == null
        ? fromBalance
        : Math.min(fromBalance, Math.max(0, account.remainingCredits))
    if (amount <= 0) return { allowed: true, available }
    if (available < amount) {
      return {
        allowed: false,
        available,
        reason: 'Insufficient lead credits.',
      }
    }
    return { allowed: true, available }
  },

  async reserve(input: {
    tenantId: string
    amount: number
    reservationId: string
    referenceType?: string
    referenceId?: string
    description?: string
  }): Promise<{ reservationId: string; amount: number }> {
    await delay(10)
    if (input.amount < 0) {
      throw new AppError('Invalid reservation amount', {
        code: 'validation_failed',
        status: 400,
      })
    }
    const check = await this.canReserve(input.tenantId, input.amount)
    if (!check.allowed) {
      throw new AppError(check.reason ?? 'Insufficient lead credits.', {
        code: 'insufficient_credits',
        status: 402,
      })
    }
    const account = ensureAccount(input.tenantId)
    const before = account.balance
    account.reserved += input.amount
    syncRemaining(account)
    reservations.set(input.reservationId, {
      tenantId: input.tenantId,
      amount: input.amount,
      accountId: account.id,
    })
    appendLedger({
      account,
      type: 'reservation',
      amount: -input.amount,
      balanceBefore: before,
      balanceAfter: account.balance,
      description: input.description ?? 'Credit reservation',
      referenceType: input.referenceType,
      referenceId: input.referenceId ?? input.reservationId,
    })
    return { reservationId: input.reservationId, amount: input.amount }
  },

  async consume(input: {
    reservationId: string
    amount?: number
    description?: string
    referenceType?: string
    referenceId?: string
  }): Promise<{ consumed: number }> {
    await delay(10)
    const res = reservations.get(input.reservationId)
    if (!res) {
      throw new AppError('Reservation not found', { code: 'not_found', status: 404 })
    }
    const account = ensureAccount(res.tenantId)
    const consumeAmount = input.amount ?? res.amount
    if (consumeAmount > res.amount) {
      throw new AppError('Cannot consume more than reserved', {
        code: 'validation_failed',
        status: 400,
      })
    }
    const before = account.balance
    account.reserved = Math.max(0, account.reserved - res.amount)
    account.balance = Math.max(0, account.balance - consumeAmount)
    if (!billingAdminConfig.allowNegativeBalance && account.balance < 0) {
      account.balance = 0
    }
    account.usedCredits += consumeAmount
    // Release unused reserved remainder back to available (already removed from reserved)
    syncRemaining(account)
    reservations.delete(input.reservationId)
    appendLedger({
      account,
      type: 'consumption',
      amount: -consumeAmount,
      balanceBefore: before,
      balanceAfter: account.balance,
      description: input.description ?? 'Credit consumption',
      referenceType: input.referenceType,
      referenceId: input.referenceId ?? input.reservationId,
    })
    return { consumed: consumeAmount }
  },

  async release(reservationId: string): Promise<void> {
    await delay(5)
    const res = reservations.get(reservationId)
    if (!res) return
    const account = ensureAccount(res.tenantId)
    const before = account.balance
    account.reserved = Math.max(0, account.reserved - res.amount)
    syncRemaining(account)
    reservations.delete(reservationId)
    appendLedger({
      account,
      type: 'release',
      amount: res.amount,
      balanceBefore: before,
      balanceAfter: account.balance,
      description: 'Released unused credit reservation',
      referenceId: reservationId,
      referenceType: 'reservation',
    })
  },

  async allocate(input: {
    tenantId: string
    amount: number
    description: string
    referenceType?: string
    referenceId?: string
  }): Promise<CreditAccount> {
    await delay(10)
    const account = ensureAccount(input.tenantId)
    const before = account.balance
    account.balance += input.amount
    if (account.monthlyLimit == null) {
      // keep existing
    }
    syncRemaining(account)
    appendLedger({
      account,
      type: 'plan_allocation',
      amount: input.amount,
      balanceBefore: before,
      balanceAfter: account.balance,
      description: input.description,
      referenceType: input.referenceType ?? 'subscription',
      referenceId: input.referenceId,
    })
    return account
  },

  async refund(input: {
    tenantId: string
    amount: number
    description: string
    referenceId?: string
  }): Promise<void> {
    await delay(10)
    const account = ensureAccount(input.tenantId)
    const before = account.balance
    account.balance += input.amount
    syncRemaining(account)
    appendLedger({
      account,
      type: 'refund',
      amount: input.amount,
      balanceBefore: before,
      balanceAfter: account.balance,
      description: input.description,
      referenceId: input.referenceId,
      referenceType: 'payment',
    })
  },

  async adjust(input: {
    tenantId: string
    amount: number
    description: string
  }): Promise<void> {
    await delay(10)
    const ctx = requireAuthContext()
    if (!ctx.user.isSuperAdmin) {
      throw new AppError('Only platform owners can adjust credits', {
        code: 'forbidden',
        status: 403,
      })
    }
    const account = ensureAccount(input.tenantId)
    const before = account.balance
    account.balance = Math.max(0, account.balance + input.amount)
    syncRemaining(account)
    appendLedger({
      account,
      type: 'adjustment',
      amount: input.amount,
      balanceBefore: before,
      balanceAfter: account.balance,
      description: input.description,
      createdBy: ctx.user.id,
    })
    seedData.auditLogs.unshift({
      id: `audit_${crypto.randomUUID()}`,
      userId: ctx.user.id,
      tenantId: input.tenantId,
      businessId: null,
      action: AUDIT_ACTIONS.CREDIT_TRANSACTION,
      entityType: 'credit_account',
      entityId: account.id,
      metadata: { amount: input.amount, description: input.description },
      timestamp: new Date().toISOString(),
      ipAddress: null,
    })
  },

  async getLedger(tenantId?: string): Promise<CreditTransaction[]> {
    await delay(10)
    const ctx = requireAuthContext()
    requirePermission(ctx, 'subscription.view')
    const tid = tenantId ?? ctx.tenant.id
    if (tid !== ctx.tenant.id && !ctx.user.isSuperAdmin) {
      throw new AppError('Forbidden', { code: 'forbidden', status: 403 })
    }
    return seedData.creditTransactions.filter((t) => t.tenantId === tid)
  },

  reset(): void {
    reservations.clear()
  },
}
