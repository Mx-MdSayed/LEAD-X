import type { PlanId } from '@/config/plans'
import type { ISODateString, Timestamps, UUID } from './common'

export const SUBSCRIPTION_STATUSES = {
  TRIALING: 'trialing',
  ACTIVE: 'active',
  PAST_DUE: 'past_due',
  CANCELLED: 'cancelled',
  EXPIRED: 'expired',
} as const

export type SubscriptionStatus =
  (typeof SUBSCRIPTION_STATUSES)[keyof typeof SUBSCRIPTION_STATUSES]

export interface Subscription extends Timestamps {
  id: UUID
  tenantId: UUID
  planId: PlanId
  status: SubscriptionStatus
  currentPeriodStart: ISODateString
  currentPeriodEnd: ISODateString
  cancelAtPeriodEnd: boolean
  externalSubscriptionId: string | null
}

export interface CreditAccount extends Timestamps {
  id: UUID
  tenantId: UUID
  monthlyLimit: number | null
  usedCredits: number
  remainingCredits: number | null
  periodStart: ISODateString
  periodEnd: ISODateString
}

export const CREDIT_TRANSACTION_TYPES = {
  ALLOCATION: 'allocation',
  USAGE: 'usage',
  PURCHASE: 'purchase',
  RESET: 'reset',
  ADJUSTMENT: 'adjustment',
  REFUND: 'refund',
} as const

export type CreditTransactionType =
  (typeof CREDIT_TRANSACTION_TYPES)[keyof typeof CREDIT_TRANSACTION_TYPES]

export interface CreditTransaction extends Timestamps {
  id: UUID
  tenantId: UUID
  creditAccountId: UUID
  type: CreditTransactionType
  amount: number
  balanceAfter: number | null
  campaignId: UUID | null
  reason: string
  metadata: Record<string, unknown> | null
  createdBy: UUID | null
}
