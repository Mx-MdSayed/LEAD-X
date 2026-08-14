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
  currency?: string
  amount?: number
  startDate?: ISODateString | null
  provider: string
  paymentProvider?: string
  providerCustomerId: string | null
  providerSubscriptionId: string | null
  currentPeriodStart: ISODateString
  currentPeriodEnd: ISODateString
  trialStart: ISODateString | null
  trialEnd: ISODateString | null
  cancelAtPeriodEnd: boolean
  cancelledAt: ISODateString | null
  /** Snapshot of plan price/limits at activation — do not rewrite on catalog price change */
  planSnapshot?: Record<string, unknown> | null
  pendingPlanId?: PlanId | null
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
  CREATED: 'created',
  PENDING: 'pending',
  SUCCESS: 'success',
  FAILED: 'failed',
  REFUNDED: 'refunded',
  CANCELLED: 'cancelled',
} as const

export type PaymentStatus = (typeof PAYMENT_STATUSES)[keyof typeof PAYMENT_STATUSES]

export const PAYMENT_TYPES = {
  SUBSCRIPTION: 'subscription',
  UPGRADE: 'upgrade',
  DOWNGRADE: 'downgrade',
  RENEWAL: 'renewal',
  MANUAL_ADJUSTMENT: 'manual_adjustment',
  REFUND: 'refund',
} as const

export type PaymentType = (typeof PAYMENT_TYPES)[keyof typeof PAYMENT_TYPES]

export interface Payment {
  id: UUID
  tenantId: UUID
  subscriptionId: UUID | null
  amount: number
  currency: string
  status: PaymentStatus
  provider: string
  providerPaymentId: string | null
  providerOrderId?: string | null
  invoiceId: UUID | null
  planId: PlanId | null
  paymentType?: PaymentType
  paidAt: ISODateString | null
  failureReason: string | null
  createdAt: ISODateString
  updatedAt: ISODateString
}

export const INVOICE_STATUSES = {
  DRAFT: 'draft',
  OPEN: 'open',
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
  providerInvoiceId?: string | null
  amount: number
  currency: string
  status: InvoiceStatus
  planId: PlanId | null
  billingPeriodStart: ISODateString
  billingPeriodEnd: ISODateString
  issueDate?: ISODateString
  issuedAt: ISODateString
  dueDate?: ISODateString | null
  dueAt: ISODateString | null
  paidAt: ISODateString | null
  invoiceUrl?: string | null
  subtotal?: number
  taxAmount?: number
  discountAmount?: number
  totalAmount?: number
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
  | 'manual_runs'
  | 'campaigns_created'
  | 'businesses_created'
  | 'team_members'

export interface UsageRecord {
  id: UUID
  tenantId: UUID
  periodId: UUID
  subscriptionId?: UUID | null
  feature: UsageFeature
  metric?: UsageFeature
  quantity: number
  creditsUsed: number
  source?: string | null
  referenceId?: string | null
  periodStart?: ISODateString
  periodEnd?: ISODateString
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

export const DISCOUNT_TYPES = {
  PERCENTAGE: 'percentage',
  FIXED: 'fixed',
} as const

export type DiscountType = (typeof DISCOUNT_TYPES)[keyof typeof DISCOUNT_TYPES]

/** Future-ready discount codes — V1 may keep disabled */
export interface DiscountCode {
  id: UUID
  code: string
  type: DiscountType
  value: number
  maxUses: number | null
  usedCount: number
  validFrom: ISODateString | null
  validUntil: ISODateString | null
  active: boolean
  createdAt: ISODateString
  updatedAt: ISODateString
}

export interface TrialHistoryRecord {
  id: UUID
  tenantId: UUID
  userId: UUID | null
  startedAt: ISODateString
  endedAt: ISODateString | null
  converted: boolean
  paymentFingerprint: string | null
  createdAt: ISODateString
}

export interface PlatformBillingMetrics {
  mrr: number
  /** Estimated ARR = MRR × 12 */
  estimatedArr: number
  activeSubscribers: number
  trialUsers: number
  paidUsers: number
  cancelledUsers: number
  churnedUsers: number
  pastDueUsers: number
  failedPayments: number
  monthlyRevenue: number
  totalRevenue: number
  refunds: number
  totalCustomers: number
  newSubscriptionsThisPeriod: number
  cancellationsThisPeriod: number
  upgradesThisPeriod: number
  downgradesThisPeriod: number
  renewalsThisPeriod: number
  trialConversionRate: number | null
  churnRate: number | null
  revenueByPlan: Array<{
    planId: PlanId
    code: string
    name: string
    subscribers: number
    revenue: number
    isTrial: boolean
  }>
}

export type ReconciliationFlag =
  | 'PAYMENT_WITHOUT_SUBSCRIPTION'
  | 'SUBSCRIPTION_WITHOUT_PAYMENT'
  | 'WEBHOOK_PROCESSING_ERROR'

export interface ReconciliationIssue {
  flag: ReconciliationFlag
  entityId: string
  tenantId: string | null
  message: string
  createdAt: ISODateString
}

export interface OwnerCustomerBillingRow {
  tenantId: string
  customerName: string
  email: string
  businessCount: number
  campaignCount: number
  planId: PlanId | null
  planName: string | null
  status: SubscriptionStatus | null
  subscriptionStart: string | null
  renewalDate: string | null
  usageSummary: string
  mrr: number
  lastPaymentAt: string | null
}

export interface UsageDashboardSummary {
  periodStart: string
  periodEnd: string
  metrics: Array<{
    metric: UsageFeature
    label: string
    used: number
    limit: number | null
    remaining: number | null
    unlimited: boolean
  }>
}
