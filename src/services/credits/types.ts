import type { CreditAccount, CreditTransaction, CreditTransactionType } from '@/types'

export interface CreditUsageInput {
  tenantId: string
  amount: number
  reason: string
  campaignId?: string | null
  metadata?: Record<string, unknown> | null
}

export interface CreditService {
  getAccount(tenantId: string): Promise<CreditAccount>
  getRemaining(tenantId: string): Promise<number | null>
  recordUsage(input: CreditUsageInput): Promise<CreditTransaction>
  recordTransaction(input: {
    tenantId: string
    type: CreditTransactionType
    amount: number
    reason: string
    campaignId?: string | null
    metadata?: Record<string, unknown> | null
  }): Promise<CreditTransaction>
  resetPeriod(tenantId: string): Promise<CreditAccount>
  listTransactions(tenantId: string): Promise<CreditTransaction[]>
}
