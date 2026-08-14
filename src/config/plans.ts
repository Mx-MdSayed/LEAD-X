/**
 * Centralized subscription plan configuration (Prompt 08 + Prompt 14).
 * Do NOT hard-code prices or limits throughout React components.
 * Owner may override via planCatalog / DB later.
 *
 * Plan codes: TRIAL | STARTER | PRO | BUSINESS | ENTERPRISE
 * Legacy aliases: growth → pro, professional → business
 */

export type PlanId = 'trial' | 'starter' | 'pro' | 'business' | 'enterprise'

/** Historical IDs retained for migration of existing seed/subscriptions */
export type LegacyPlanId = 'growth' | 'professional'

export type PlanStatus = 'active' | 'inactive' | 'hidden'

export type BillingInterval = 'monthly' | 'yearly'

export type PlanFeatureKey =
  | 'businesses'
  | 'campaigns'
  | 'daily_leads'
  | 'monthly_leads'
  | 'ai_qualifications'
  | 'verifications'
  | 'exports'
  | 'team_users'
  | 'api_access'
  | 'advanced_analytics'
  | 'priority_support'
  | 'daily_automation'
  | 'advanced_verification'
  | 'ai_qualification'
  | 'csv_import'
  | 'bulk_verification'
  | 'bulk_qualification'
  | 'email_reports'
  | 'custom_policies'

export interface PlanLimitDefinition {
  feature: PlanFeatureKey
  /** null + unlimited=true means unlimited; never use Infinity in DB math */
  limitValue: number | null
  unlimited: boolean
}

export interface SubscriptionPlanConfig {
  id: PlanId
  code: 'TRIAL' | 'STARTER' | 'PRO' | 'BUSINESS' | 'ENTERPRISE' | string
  name: string
  description: string
  monthlyPrice: number
  currency: 'INR'
  billingInterval: BillingInterval
  trialDays: number
  trialPrice: number | null
  trialDurationDays: number
  active: boolean
  activeCampaignLimit: number | null
  activeBusinessLimit: number | null
  monthlyCreditLimit: number | null
  monthlyLeadLimit: number | null
  dailyLeadLimit: number | null
  aiQualificationLimit: number | null
  verificationLimit: number | null
  exportLimit: number | null
  teamMemberLimit: number | null
  manualRunsLimit: number | null
  limits: PlanLimitDefinition[]
  featureFlags: Partial<Record<PlanFeatureKey, boolean>>
  features: string[]
  status: PlanStatus
  isIntroductory?: boolean
  /** Future CUSTOM enterprise pricing marker */
  customPricing?: boolean
  sortOrder: number
  periodCreditAllocation: number
}

export const DEFAULT_CURRENCY = 'INR' as const

const baseFlags = {
  daily_automation: true,
  advanced_verification: true,
  ai_qualification: true,
  csv_import: true,
  exports: true,
} as const

export const SUBSCRIPTION_PLANS: Record<PlanId, SubscriptionPlanConfig> = {
  trial: {
    id: 'trial',
    code: 'TRIAL',
    name: 'Trial',
    description: '₹99 / 1 month trial to evaluate LeadX before choosing a monthly plan.',
    monthlyPrice: 99,
    currency: DEFAULT_CURRENCY,
    billingInterval: 'monthly',
    trialDays: 30,
    trialDurationDays: 30,
    trialPrice: 99,
    active: true,
    activeCampaignLimit: 1,
    activeBusinessLimit: 1,
    monthlyCreditLimit: 50,
    monthlyLeadLimit: 50,
    dailyLeadLimit: 5,
    aiQualificationLimit: 25,
    verificationLimit: 25,
    exportLimit: 5,
    teamMemberLimit: 1,
    manualRunsLimit: 5,
    periodCreditAllocation: 50,
    limits: [
      { feature: 'businesses', limitValue: 1, unlimited: false },
      { feature: 'campaigns', limitValue: 1, unlimited: false },
      { feature: 'daily_leads', limitValue: 5, unlimited: false },
      { feature: 'monthly_leads', limitValue: 50, unlimited: false },
      { feature: 'ai_qualifications', limitValue: 25, unlimited: false },
      { feature: 'verifications', limitValue: 25, unlimited: false },
      { feature: 'exports', limitValue: 5, unlimited: false },
      { feature: 'team_users', limitValue: 1, unlimited: false },
    ],
    featureFlags: {
      ...baseFlags,
      bulk_verification: false,
      bulk_qualification: false,
      email_reports: true,
      priority_support: false,
      advanced_analytics: false,
      api_access: false,
      custom_policies: false,
    },
    features: [
      'Up to 5 leads/day (not guaranteed)',
      'Up to 50 leads/month',
      '1 business · 1 campaign',
      'Limited verification & AI qualification',
      'Limited export',
    ],
    status: 'active',
    isIntroductory: true,
    sortOrder: 0,
  },
  starter: {
    id: 'starter',
    code: 'STARTER',
    name: 'Starter',
    description: 'For small teams starting AI-powered lead discovery.',
    monthlyPrice: 599,
    currency: DEFAULT_CURRENCY,
    billingInterval: 'monthly',
    trialDays: 0,
    trialDurationDays: 0,
    trialPrice: null,
    active: true,
    activeCampaignLimit: 3,
    activeBusinessLimit: 1,
    monthlyCreditLimit: 250,
    monthlyLeadLimit: 250,
    dailyLeadLimit: 10,
    aiQualificationLimit: 100,
    verificationLimit: 100,
    exportLimit: 50,
    teamMemberLimit: 2,
    manualRunsLimit: 10,
    periodCreditAllocation: 250,
    limits: [
      { feature: 'businesses', limitValue: 1, unlimited: false },
      { feature: 'campaigns', limitValue: 3, unlimited: false },
      { feature: 'daily_leads', limitValue: 10, unlimited: false },
      { feature: 'monthly_leads', limitValue: 250, unlimited: false },
      { feature: 'ai_qualifications', limitValue: 100, unlimited: false },
      { feature: 'verifications', limitValue: 100, unlimited: false },
      { feature: 'exports', limitValue: 50, unlimited: false },
      { feature: 'team_users', limitValue: 2, unlimited: false },
    ],
    featureFlags: {
      ...baseFlags,
      bulk_verification: false,
      bulk_qualification: false,
      email_reports: true,
      priority_support: false,
      advanced_analytics: false,
      api_access: false,
      custom_policies: false,
    },
    features: [
      'Up to 10 leads/day (not guaranteed)',
      'Up to 250 leads/month',
      '1 business · 3 campaigns',
      'Verification & AI qualification (limited)',
      'CSV export · daily automation',
    ],
    status: 'active',
    sortOrder: 1,
  },
  pro: {
    id: 'pro',
    code: 'PRO',
    name: 'Pro',
    description: 'For growing teams running multiple campaigns.',
    monthlyPrice: 1499,
    currency: DEFAULT_CURRENCY,
    billingInterval: 'monthly',
    trialDays: 0,
    trialDurationDays: 0,
    trialPrice: null,
    active: true,
    activeCampaignLimit: 10,
    activeBusinessLimit: 3,
    monthlyCreditLimit: 750,
    monthlyLeadLimit: 750,
    dailyLeadLimit: 30,
    aiQualificationLimit: 400,
    verificationLimit: 400,
    exportLimit: 200,
    teamMemberLimit: 5,
    manualRunsLimit: 30,
    periodCreditAllocation: 750,
    limits: [
      { feature: 'businesses', limitValue: 3, unlimited: false },
      { feature: 'campaigns', limitValue: 10, unlimited: false },
      { feature: 'daily_leads', limitValue: 30, unlimited: false },
      { feature: 'monthly_leads', limitValue: 750, unlimited: false },
      { feature: 'ai_qualifications', limitValue: 400, unlimited: false },
      { feature: 'verifications', limitValue: 400, unlimited: false },
      { feature: 'exports', limitValue: 200, unlimited: false },
      { feature: 'team_users', limitValue: 5, unlimited: false },
    ],
    featureFlags: {
      ...baseFlags,
      bulk_verification: true,
      bulk_qualification: true,
      email_reports: true,
      priority_support: false,
      advanced_analytics: true,
      api_access: false,
      custom_policies: false,
    },
    features: [
      'Up to 30 leads/day (not guaranteed)',
      'Up to 750 leads/month',
      '3 businesses · 10 campaigns',
      'Bulk verification & AI qualification',
      'Advanced analytics · team collaboration',
    ],
    status: 'active',
    sortOrder: 2,
  },
  business: {
    id: 'business',
    code: 'BUSINESS',
    name: 'Business',
    description: 'For established sales ops with higher volume needs.',
    monthlyPrice: 2999,
    currency: DEFAULT_CURRENCY,
    billingInterval: 'monthly',
    trialDays: 0,
    trialDurationDays: 0,
    trialPrice: null,
    active: true,
    activeCampaignLimit: 25,
    activeBusinessLimit: 10,
    monthlyCreditLimit: 2000,
    monthlyLeadLimit: 2000,
    dailyLeadLimit: 75,
    aiQualificationLimit: 1200,
    verificationLimit: 1200,
    exportLimit: 1000,
    teamMemberLimit: 15,
    manualRunsLimit: 75,
    periodCreditAllocation: 2000,
    limits: [
      { feature: 'businesses', limitValue: 10, unlimited: false },
      { feature: 'campaigns', limitValue: 25, unlimited: false },
      { feature: 'daily_leads', limitValue: 75, unlimited: false },
      { feature: 'monthly_leads', limitValue: 2000, unlimited: false },
      { feature: 'ai_qualifications', limitValue: 1200, unlimited: false },
      { feature: 'verifications', limitValue: 1200, unlimited: false },
      { feature: 'exports', limitValue: 1000, unlimited: false },
      { feature: 'team_users', limitValue: 15, unlimited: false },
    ],
    featureFlags: {
      ...baseFlags,
      bulk_verification: true,
      bulk_qualification: true,
      email_reports: true,
      priority_support: false,
      advanced_analytics: true,
      api_access: true,
      custom_policies: true,
    },
    features: [
      'Up to 75 leads/day (not guaranteed)',
      'Up to 2,000 leads/month',
      '10 businesses · 25 campaigns',
      'API access · custom policies',
      'Higher AI & verification limits',
    ],
    status: 'active',
    sortOrder: 3,
  },
  enterprise: {
    id: 'enterprise',
    code: 'ENTERPRISE',
    name: 'Enterprise',
    description: 'High configurable limits with priority support. Not unlimited by default.',
    monthlyPrice: 9999,
    currency: DEFAULT_CURRENCY,
    billingInterval: 'monthly',
    trialDays: 0,
    trialDurationDays: 0,
    trialPrice: null,
    active: true,
    activeCampaignLimit: 100,
    activeBusinessLimit: 50,
    monthlyCreditLimit: 10000,
    monthlyLeadLimit: 10000,
    dailyLeadLimit: 200,
    aiQualificationLimit: 5000,
    verificationLimit: 5000,
    exportLimit: 5000,
    teamMemberLimit: 50,
    manualRunsLimit: 200,
    periodCreditAllocation: 10000,
    limits: [
      { feature: 'businesses', limitValue: 50, unlimited: false },
      { feature: 'campaigns', limitValue: 100, unlimited: false },
      { feature: 'daily_leads', limitValue: 200, unlimited: false },
      { feature: 'monthly_leads', limitValue: 10000, unlimited: false },
      { feature: 'ai_qualifications', limitValue: 5000, unlimited: false },
      { feature: 'verifications', limitValue: 5000, unlimited: false },
      { feature: 'exports', limitValue: 5000, unlimited: false },
      { feature: 'team_users', limitValue: 50, unlimited: false },
    ],
    featureFlags: {
      ...baseFlags,
      bulk_verification: true,
      bulk_qualification: true,
      email_reports: true,
      priority_support: true,
      advanced_analytics: true,
      api_access: true,
      custom_policies: true,
    },
    features: [
      'High configurable lead limits (not guaranteed counts)',
      'Up to 50 businesses · 100 campaigns (owner-configurable)',
      'Priority support · custom onboarding ready',
      'API access · custom policies',
      'Future CUSTOM pricing supported',
    ],
    status: 'active',
    customPricing: true,
    sortOrder: 4,
  },
}

/** Mutable runtime catalog — admin can update without rewriting historical invoices */
export const planCatalog: Record<PlanId, SubscriptionPlanConfig> = structuredClone(
  SUBSCRIPTION_PLANS,
)

export function normalizePlanId(id: string): PlanId {
  if (id === 'growth') return 'pro'
  if (id === 'professional') return 'business'
  if (id in SUBSCRIPTION_PLANS) return id as PlanId
  throw new Error(`Unknown plan id: ${id}`)
}

export function isPlanId(value: string | undefined | null): value is PlanId {
  return (
    value === 'trial' ||
    value === 'starter' ||
    value === 'pro' ||
    value === 'business' ||
    value === 'enterprise' ||
    value === 'growth' ||
    value === 'professional'
  )
}

export function getActivePlans(): SubscriptionPlanConfig[] {
  return Object.values(planCatalog)
    .filter((plan) => plan.active && plan.status === 'active')
    .sort((a, b) => a.sortOrder - b.sortOrder)
}

export function getPlanById(id: PlanId | LegacyPlanId | string): SubscriptionPlanConfig {
  const normalized = normalizePlanId(String(id))
  return planCatalog[normalized] ?? SUBSCRIPTION_PLANS[normalized]
}

export function formatPrice(amount: number, currency: string = DEFAULT_CURRENCY): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency,
    maximumFractionDigits: 0,
  }).format(amount)
}

export function hasPlanFeature(
  planId: PlanId | LegacyPlanId | string,
  feature: PlanFeatureKey,
): boolean {
  const plan = getPlanById(planId)
  return Boolean(plan.featureFlags[feature])
}

export const PLAN_IDS: PlanId[] = ['trial', 'starter', 'pro', 'business', 'enterprise']
