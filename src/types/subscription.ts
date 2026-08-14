import type { PlanId, BillingInterval } from '@/config/plans'
import type { ISODateString, Timestamps, UUID } from './common'

export const SUBSCRIPTION_STATUSES = {
  TRIALING: 'trialing',
  ACTIVE: 'active',
  PAST_DUE: 'past_due',
  PAUSED: 'paused',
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
  billingInterval: BillingInterval
  provider: string
  providerCustomerId: string | null
  providerSubscriptionId: string | null
  currentPeriodStart: ISODateString
  currentPeriodEnd: ISODateString
  trialStart: ISODateString | null
  trialEnd: ISODateString | null
  cancelAtPeriodEnd: boolean
  cancelledAt: ISODateString | null
  /** @deprecated prefer providerSubscriptionId */
  externalSubscriptionId: string | null
}

export interface CreditAccount extends Timestamps {
  id: UUID
  tenantId: UUID
  /** Available spendable balance */
  balance: number
  /** Reserved but not yet consumed */
  reserved: number
  monthlyLimit: number | null
  usedCredits: number
  /** Derived convenience: balance when tracked; else monthlyLimit - used */
  remainingCredits: number | null
  periodStart: ISODateString
  periodEnd: ISODateString
}

export const CREDIT_TRANSACTION_TYPES = {
  PURCHASE: 'purchase',
  PLAN_ALLOCATION: 'plan_allocation',
  RESERVATION: 'reservation',
  CONSUMPTION: 'consumption',
  RELEASE: 'release',
  REFUND: 'refund',
  ADJUSTMENT: 'adjustment',
  EXPIRY: 'expiry',
  /** legacy aliases retained for seed compatibility */
  ALLOCATION: 'allocation',
  USAGE: 'usage',
  RESET: 'reset',
} as const

export type CreditTransactionType =
  (typeof CREDIT_TRANSACTION_TYPES)[keyof typeof CREDIT_TRANSACTION_TYPES]

export interface CreditTransaction {
  id: UUID
  tenantId: UUID
  creditAccountId: UUID
  type: CreditTransactionType
  amount: number
  balanceBefore: number | null
  balanceAfter: number | null
  referenceType: string | null
  referenceId: string | null
  description: string
  campaignId: UUID | null
  /** Attribution — derived from campaign when available; never separate payment accounts */
  businessId: UUID | null
  metadata: Record<string, unknown> | null
  createdBy: UUID | null
  createdAt: ISODateString
}

export const PAYMENT_STATUSES = {
  PENDING: 'pending',
  SUCCESS: 'success',
  FAILED: 'failed',
  REFUNDED: 'refunded',
  CANCELLED: 'cancelled',
} as const

export type PaymentStatus = (typeof PAYMENT_STATUSES)[keyof typeof PAYMENT_STATUSES]

export interface Payment {
  id: UUID
  tenantId: UUID
  subscriptionId: UUID | null
  amount: number
  currency: string
  status: PaymentStatus
  provider: string
  providerPaymentId: string | null
  invoiceId: UUID | null
  planId: PlanId | null
  paidAt: ISODateString | null
  failureReason: string | null
  createdAt: ISODateString
  updatedAt: ISODateString
}

export const INVOICE_STATUSES = {
  DRAFT: 'draft',
  ISSUED: 'issued',
  PAID: 'paid',
  FAILED: 'failed',
  VOID: 'void',
  REFUNDED: 'refunded',
} as const

export type InvoiceStatus = (typeof INVOICE_STATUSES)[keyof typeof INVOICE_STATUSES]

export interface Invoice {
  id: UUID
  tenantId: UUID
  subscriptionId: UUID | null
  invoiceNumber: string
  amount: number
  currency: string
  status: InvoiceStatus
  planId: PlanId | null
  billingPeriodStart: ISODateString
  billingPeriodEnd: ISODateString
  issuedAt: ISODateString
  paidAt: ISODateString | null
  dueAt: ISODateString | null
  createdAt: ISODateString
}

export const SUBSCRIPTION_EVENT_TYPES = {
  TRIAL_STARTED: 'trial_started',
  SUBSCRIPTION_CREATED: 'subscription_created',
  UPGRADED: 'upgraded',
  DOWNGRADED: 'downgraded',
  RENEWED: 'renewed',
  CANCELLED: 'cancelled',
  EXPIRED: 'expired',
  PAUSED: 'paused',
  RESUMED: 'resumed',
  PAYMENT_FAILED: 'payment_failed',
} as const

export type SubscriptionEventType =
  (typeof SUBSCRIPTION_EVENT_TYPES)[keyof typeof SUBSCRIPTION_EVENT_TYPES]

export interface SubscriptionEvent {
  id: UUID
  tenantId: UUID
  subscriptionId: UUID
  eventType: SubscriptionEventType
  oldValue: string | null
  newValue: string | null
  metadata: Record<string, unknown> | null
  createdAt: ISODateString
}

export interface PaymentWebhookEvent {
  id: UUID
  provider: string
  eventId: string
  eventType: string
  payloadHash: string
  processed: boolean
  processedAt: ISODateString | null
  errorMessage: string | null
  createdAt: ISODateString
}

export interface UsagePeriod {
  id: UUID
  tenantId: UUID
  subscriptionId: UUID
  periodStart: ISODateString
  periodEnd: ISODateString
  createdAt: ISODateString
}

export type UsageFeature =
  | 'leads_discovered'
  | 'leads_delivered'
  | 'verifications'
  | 'ai_qualifications'
  | 'exports'

export interface UsageRecord {
  id: UUID
  tenantId: UUID
  periodId: UUID
  feature: UsageFeature
  quantity: number
  creditsUsed: number
  createdAt: ISODateString
}

export interface PlanVersion {
  id: UUID
  planId: PlanId
  version: number
  price: number
  currency: string
  effectiveFrom: ISODateString
  snapshot: Record<string, unknown>
  createdAt: ISODateString
}

export interface PlatformBillingMetrics {
  mrr: number
  activeSubscribers: number
  trialUsers: number
  paidUsers: number
  cancelledUsers: number
  failedPayments: number
  monthlyRevenue: number
  refunds: number
  totalCustomers: number
  newSubscriptionsThisPeriod: number
  cancellationsThisPeriod: number
}
