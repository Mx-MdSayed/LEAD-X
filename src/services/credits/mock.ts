import type { CreditService, CreditUsageInput } from './types'
import type { CreditAccount, CreditTransaction, CreditTransactionType } from '@/types'
import { seedData } from '@/data/seed'
import { AppError } from '@/lib/errors'

/**
 * Legacy credit helper — prefer creditService for new code.
 */
export class MockCreditService implements CreditService {
  async getAccount(tenantId: string): Promise<CreditAccount> {
    const account = seedData.creditAccounts.find((a) => a.tenantId === tenantId)
    if (!account) {
      throw new AppError('Credit account not found', { code: 'not_found', status: 404 })
    }
    return account
  }

  async getRemaining(tenantId: string): Promise<number | null> {
    const account = await this.getAccount(tenantId)
    return account.remainingCredits
  }

  async recordUsage(input: CreditUsageInput): Promise<CreditTransaction> {
    return this.recordTransaction({
      tenantId: input.tenantId,
      type: 'usage',
      amount: -Math.abs(input.amount),
      reason: input.reason,
      campaignId: input.campaignId,
      metadata: input.metadata,
    })
  }

  async recordTransaction(input: {
    tenantId: string
    type: CreditTransactionType
    amount: number
    reason: string
    campaignId?: string | null
    metadata?: Record<string, unknown> | null
  }): Promise<CreditTransaction> {
    const account = await this.getAccount(input.tenantId)
    const before = account.balance ?? account.remainingCredits ?? 0
    const nextUsed = account.usedCredits + (input.amount < 0 ? Math.abs(input.amount) : 0)
    account.balance = Math.max(0, before + input.amount)
    account.usedCredits = nextUsed
    account.remainingCredits = Math.max(0, account.balance - (account.reserved ?? 0))
    account.updatedAt = new Date().toISOString()

    const tx: CreditTransaction = {
      id: `ctx_${crypto.randomUUID()}`,
      tenantId: input.tenantId,
      creditAccountId: account.id,
      type: input.type,
      amount: input.amount,
      balanceBefore: before,
      balanceAfter: account.balance,
      referenceType: null,
      referenceId: null,
      description: input.reason,
      campaignId: input.campaignId ?? null,
      businessId: input.campaignId
        ? seedData.campaigns.find((c) => c.id === input.campaignId)?.businessId ?? null
        : null,
      metadata: input.metadata ?? null,
      createdBy: null,
      createdAt: new Date().toISOString(),
    }
    seedData.creditTransactions.unshift(tx)
    return tx
  }

  async resetPeriod(tenantId: string): Promise<CreditAccount> {
    const account = await this.getAccount(tenantId)
    account.usedCredits = 0
    account.balance = account.monthlyLimit ?? account.balance
    account.remainingCredits = account.balance
    account.periodStart = new Date().toISOString()
    account.periodEnd = new Date(Date.now() + 1000 * 60 * 60 * 24 * 30).toISOString()
    account.updatedAt = new Date().toISOString()
    await this.recordTransaction({
      tenantId,
      type: 'reset',
      amount: account.monthlyLimit ?? 0,
      reason: 'Monthly credit reset',
    })
    return account
  }

  async listTransactions(tenantId: string): Promise<CreditTransaction[]> {
    return seedData.creditTransactions.filter((t) => t.tenantId === tenantId)
  }
}
