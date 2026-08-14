/**
 * Centralized subscription plan configuration.
 * Admin may override these values later via system settings / DB.
 * Do NOT hard-code pricing elsewhere in the application.
 */

export type PlanId = 'trial' | 'starter' | 'growth' | 'professional' | 'enterprise'

export type PlanStatus = 'active' | 'inactive' | 'hidden'

export interface SubscriptionPlanConfig {
  id: PlanId
  name: string
  monthlyPrice: number
  currency: 'INR'
  trialPrice: number | null
  activeCampaignLimit: number
  /** Active (non-archived) businesses allowed. null = unlimited / custom. */
  activeBusinessLimit: number | null
  monthlyCreditLimit: number | null
  teamMemberLimit: number
  features: string[]
  status: PlanStatus
  isIntroductory?: boolean
  sortOrder: number
}

export const DEFAULT_CURRENCY = 'INR' as const

export const SUBSCRIPTION_PLANS: Record<PlanId, SubscriptionPlanConfig> = {
  trial: {
    id: 'trial',
    name: 'First Month Trial',
    monthlyPrice: 99,
    currency: DEFAULT_CURRENCY,
    trialPrice: 99,
    activeCampaignLimit: 1,
    activeBusinessLimit: 1,
    monthlyCreditLimit: null,
    teamMemberLimit: 1,
    features: [
      '1 active business',
      '1 active campaign',
      'Lead discovery pipeline',
      'Verification & scoring foundation',
      'Export-ready lead management',
    ],
    status: 'active',
    isIntroductory: true,
    sortOrder: 0,
  },
  starter: {
    id: 'starter',
    name: 'Starter',
    monthlyPrice: 599,
    currency: DEFAULT_CURRENCY,
    trialPrice: null,
    activeCampaignLimit: 2,
    activeBusinessLimit: 1,
    monthlyCreditLimit: null,
    teamMemberLimit: 2,
    features: [
      '1 active business',
      '2 active campaigns',
      'Daily lead feed',
      'Lead quality scoring',
      'CSV export',
    ],
    status: 'active',
    sortOrder: 1,
  },
  growth: {
    id: 'growth',
    name: 'Growth',
    monthlyPrice: 1499,
    currency: DEFAULT_CURRENCY,
    trialPrice: null,
    activeCampaignLimit: 5,
    activeBusinessLimit: 2,
    monthlyCreditLimit: null,
    teamMemberLimit: 5,
    features: [
      '2 active businesses',
      '5 active campaigns',
      'AI targeting assistance',
      'Advanced filters & tags',
      'Team collaboration',
    ],
    status: 'active',
    sortOrder: 2,
  },
  professional: {
    id: 'professional',
    name: 'Professional',
    monthlyPrice: 2999,
    currency: DEFAULT_CURRENCY,
    trialPrice: null,
    activeCampaignLimit: 10,
    activeBusinessLimit: 5,
    monthlyCreditLimit: null,
    teamMemberLimit: 15,
    features: [
      '5 active businesses',
      '10 active campaigns',
      'Priority verification queue',
      'Analytics dashboard',
      'Role-based team access',
    ],
    status: 'active',
    sortOrder: 3,
  },
  enterprise: {
    id: 'enterprise',
    name: 'Enterprise',
    monthlyPrice: 9999,
    currency: DEFAULT_CURRENCY,
    trialPrice: null,
    activeCampaignLimit: 25,
    activeBusinessLimit: null,
    monthlyCreditLimit: null,
    teamMemberLimit: 100,
    features: [
      'Custom business limits',
      '25+ campaigns (configurable)',
      'Custom credit limits',
      'Dedicated support',
      'Admin controls & audit logs',
    ],
    status: 'active',
    sortOrder: 4,
  },
}

export function getActivePlans(): SubscriptionPlanConfig[] {
  return Object.values(SUBSCRIPTION_PLANS)
    .filter((plan) => plan.status === 'active')
    .sort((a, b) => a.sortOrder - b.sortOrder)
}

export function getPlanById(id: PlanId): SubscriptionPlanConfig {
  return SUBSCRIPTION_PLANS[id]
}

export function formatPrice(amount: number, currency: string = DEFAULT_CURRENCY): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency,
    maximumFractionDigits: 0,
  }).format(amount)
}
