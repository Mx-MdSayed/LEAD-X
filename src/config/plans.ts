/**
 * Centralized subscription plan configuration.
 * Admin may override via plan catalog / DB later.
 * Do NOT hard-code prices or limits throughout the application.
 */

export type PlanId = 'trial' | 'starter' | 'growth' | 'professional' | 'enterprise'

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

export interface PlanLimitDefinition {
  feature: PlanFeatureKey
  /** null + unlimited=true means unlimited; never use Infinity in DB math */
  limitValue: number | null
  unlimited: boolean
}

export interface SubscriptionPlanConfig {
  id: PlanId
  code: string
  name: string
  description: string
  monthlyPrice: number
  currency: 'INR'
  billingInterval: BillingInterval
  trialDays: number
  trialPrice: number | null
  /** Convenience mirrors of plan_limits for common checks */
  activeCampaignLimit: number | null
  activeBusinessLimit: number | null
  monthlyCreditLimit: number | null
  monthlyLeadLimit: number | null
  dailyLeadLimit: number | null
  aiQualificationLimit: number | null
  verificationLimit: number | null
  exportLimit: number | null
  teamMemberLimit: number | null
  /** Manual Run Now allowance per billing period (null = unlimited / not separately capped) */
  manualRunsLimit: number | null
  limits: PlanLimitDefinition[]
  featureFlags: Partial<Record<PlanFeatureKey, boolean>>
  features: string[]
  status: PlanStatus
  isIntroductory?: boolean
  sortOrder: number
  /** Credits allocated each billing period */
  periodCreditAllocation: number
}

export const DEFAULT_CURRENCY = 'INR' as const

export const SUBSCRIPTION_PLANS: Record<PlanId, SubscriptionPlanConfig> = {
  trial: {
    id: 'trial',
    code: 'TRIAL_99',
    name: 'Trial',
    description: '30-day trial to evaluate LeadX before choosing a monthly plan.',
    monthlyPrice: 99,
    currency: DEFAULT_CURRENCY,
    billingInterval: 'monthly',
    trialDays: 30,
    trialPrice: 99,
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
      api_access: false,
      advanced_analytics: false,
      priority_support: false,
      exports: true,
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
    trialPrice: null,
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
      api_access: false,
      advanced_analytics: false,
      priority_support: false,
      exports: true,
    },
    features: [
      'Up to 10 leads/day (not guaranteed)',
      'Up to 250 leads/month',
      '1 business · 3 campaigns',
      'Verification & AI qualification (limited)',
      'CSV export',
    ],
    status: 'active',
    sortOrder: 1,
  },
  growth: {
    id: 'growth',
    code: 'GROWTH',
    name: 'Growth',
    description: 'For growing teams running multiple campaigns.',
    monthlyPrice: 1499,
    currency: DEFAULT_CURRENCY,
    billingInterval: 'monthly',
    trialDays: 0,
    trialPrice: null,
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
      api_access: false,
      advanced_analytics: true,
      priority_support: false,
      exports: true,
    },
    features: [
      'Up to 30 leads/day (not guaranteed)',
      'Up to 750 leads/month',
      '3 businesses · 10 campaigns',
      'Higher verification & AI limits',
      'Team collaboration',
    ],
    status: 'active',
    sortOrder: 2,
  },
  professional: {
    id: 'professional',
    code: 'PRO',
    name: 'Pro',
    description: 'For established sales ops with higher volume needs.',
    monthlyPrice: 2999,
    currency: DEFAULT_CURRENCY,
    billingInterval: 'monthly',
    trialDays: 0,
    trialPrice: null,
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
      api_access: true,
      advanced_analytics: true,
      priority_support: false,
      exports: true,
    },
    features: [
      'Up to 75 leads/day (not guaranteed)',
      'Up to 2,000 leads/month',
      '10 businesses · 25 campaigns',
      'Higher AI & verification limits',
      'API access foundation',
    ],
    status: 'active',
    sortOrder: 3,
  },
  enterprise: {
    id: 'enterprise',
    code: 'ENTERPRISE',
    name: 'Enterprise',
    description: 'Configurable high limits with advanced controls.',
    monthlyPrice: 9999,
    currency: DEFAULT_CURRENCY,
    billingInterval: 'monthly',
    trialDays: 0,
    trialPrice: null,
    activeCampaignLimit: null,
    activeBusinessLimit: null,
    monthlyCreditLimit: null,
    monthlyLeadLimit: null,
    dailyLeadLimit: null,
    aiQualificationLimit: null,
    verificationLimit: null,
    exportLimit: null,
    teamMemberLimit: null,
    manualRunsLimit: null,
    periodCreditAllocation: 10000,
    limits: [
      { feature: 'businesses', limitValue: null, unlimited: true },
      { feature: 'campaigns', limitValue: null, unlimited: true },
      { feature: 'daily_leads', limitValue: null, unlimited: true },
      { feature: 'monthly_leads', limitValue: null, unlimited: true },
      { feature: 'ai_qualifications', limitValue: null, unlimited: true },
      { feature: 'verifications', limitValue: null, unlimited: true },
      { feature: 'exports', limitValue: null, unlimited: true },
      { feature: 'team_users', limitValue: null, unlimited: true },
    ],
    featureFlags: {
      api_access: true,
      advanced_analytics: true,
      priority_support: true,
      exports: true,
    },
    features: [
      'Configurable high lead limits (not guaranteed counts)',
      'Unlimited businesses & campaigns (configurable)',
      'High AI & verification capacity',
      'Advanced export & analytics',
      'Priority support',
    ],
    status: 'active',
    sortOrder: 4,
  },
}

/** Mutable runtime catalog — admin can update without code deploys in future */
export const planCatalog: Record<PlanId, SubscriptionPlanConfig> = structuredClone(
  SUBSCRIPTION_PLANS,
)

export function getActivePlans(): SubscriptionPlanConfig[] {
  return Object.values(planCatalog)
    .filter((plan) => plan.status === 'active')
    .sort((a, b) => a.sortOrder - b.sortOrder)
}

export function getPlanById(id: PlanId): SubscriptionPlanConfig {
  return planCatalog[id] ?? SUBSCRIPTION_PLANS[id]
}

export function formatPrice(amount: number, currency: string = DEFAULT_CURRENCY): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency,
    maximumFractionDigits: 0,
  }).format(amount)
}

export function hasPlanFeature(planId: PlanId, feature: PlanFeatureKey): boolean {
  const plan = getPlanById(planId)
  return Boolean(plan.featureFlags[feature])
}
