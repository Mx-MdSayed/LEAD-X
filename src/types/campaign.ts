import type { ISODateString, Timestamps, UUID } from './common'

export const CAMPAIGN_STATUSES = {
  DRAFT: 'draft',
  ACTIVE: 'active',
  PAUSED: 'paused',
  COMPLETED: 'completed',
  ARCHIVED: 'archived',
} as const

export type CampaignStatus = (typeof CAMPAIGN_STATUSES)[keyof typeof CAMPAIGN_STATUSES]

export type DailyLeadPreferenceLevel = 'low' | 'standard' | 'high' | 'custom'

export type TargetingVersionSource = 'ai' | 'manual' | 'ai_refined'

export const SUGGESTED_LEAD_TYPES = [
  'Buyer',
  'Seller',
  'Investor',
  'Tenant',
  'Distributor',
  'Super Stockist',
  'Dealer',
  'Retailer',
  'Wholesaler',
  'Importer',
  'Exporter',
  'Manufacturer',
  'Supplier',
  'Service Client',
  'Business Client',
  'Partner',
  'Contractor',
  'Agent',
  'Customer',
  'Other',
] as const

export const SUGGESTED_BUSINESS_TYPES = [
  'Retailer',
  'Wholesaler',
  'Distributor',
  'Super Stockist',
  'Dealer',
  'Manufacturer',
  'Importer',
  'Exporter',
  'Service Provider',
  'Agency',
  'Startup',
  'SME',
  'Enterprise',
  'Individual',
  'Other',
] as const

/**
 * Structured targeting snapshot used by campaigns and version history.
 */
export interface CampaignTargeting {
  targetIndustries: string[]
  targetBusinessTypes: string[]
  targetLeadTypes: string[]
  products: string[]
  services: string[]
  countries: string[]
  states: string[]
  cities: string[]
  locations: string[]
  includeKeywords: string[]
  excludeKeywords: string[]
  idealCustomerProfile: string
  qualificationCriteria: string[]
  exclusionCriteria: string[]
  /** Preference only — never a guaranteed lead count */
  dailyLeadPreference: DailyLeadPreferenceLevel
  customDailyLeadPreference: number | null
  autoDiscoveryEnabled: boolean
  discoveryFrequency: 'manual' | 'daily' | 'weekly' | 'custom'
}

export function emptyTargeting(): CampaignTargeting {
  return {
    targetIndustries: [],
    targetBusinessTypes: [],
    targetLeadTypes: [],
    products: [],
    services: [],
    countries: [],
    states: [],
    cities: [],
    locations: [],
    includeKeywords: [],
    excludeKeywords: [],
    idealCustomerProfile: '',
    qualificationCriteria: [],
    exclusionCriteria: [],
    dailyLeadPreference: 'standard',
    customDailyLeadPreference: null,
    autoDiscoveryEnabled: true,
    discoveryFrequency: 'manual',
  }
}

/**
 * AI campaign analysis result — strict schema.
 * confidence is null unless the provider actually returns a reliable score.
 */
export interface CampaignAnalysis {
  campaignSummary: string
  suggestedCampaignName: string
  targetIndustry: string[]
  targetBusinessTypes: string[]
  targetLeadTypes: string[]
  products: string[]
  services: string[]
  countries: string[]
  states: string[]
  cities: string[]
  locations: string[]
  includeKeywords: string[]
  excludeKeywords: string[]
  idealCustomerProfile: string
  qualificationCriteria: string[]
  exclusionCriteria: string[]
  confidence: number | null
}

export interface Campaign extends Timestamps {
  id: UUID
  tenantId: UUID
  businessId: UUID
  name: string
  description: string
  naturalLanguageRequirement: string
  status: CampaignStatus
  targeting: CampaignTargeting
  creditsUsed: number
  creditsRemainingPlaceholder: number | null
  priority: 'low' | 'normal' | 'high'
  activatedAt: ISODateString | null
  pausedAt: ISODateString | null
  archivedAt: ISODateString | null
  currentTargetingVersionId: UUID | null
  /** Schedule — IANA timezone, not abbreviations like "IST" */
  scheduleEnabled: boolean
  timezone: string
  preferredRunTime: string
  daysOfWeek: number[]
  nextRunAt: ISODateString | null
  lastRunAt: ISODateString | null
  consecutiveFailures: number
  allowRepeatedLeads: boolean
  locationExpansionMode: import('./schedule').LocationExpansionMode
  dailyLeadLimit: number | null
  maxRetries: number
}

export interface CampaignTargetingVersion {
  id: UUID
  campaignId: UUID
  tenantId: UUID
  businessId: UUID
  version: number
  targetingSnapshot: CampaignTargeting
  naturalLanguageRequirement: string
  source: TargetingVersionSource
  createdBy: UUID
  createdAt: ISODateString
  note: string | null
}

export interface CampaignListItem extends Campaign {
  businessName: string
  leadCount: number
  verifiedLeadCount: number | null
}

export interface CreateCampaignInput {
  businessId: string
  name: string
  description?: string
  naturalLanguageRequirement: string
  targeting: CampaignTargeting
  status: 'draft' | 'active'
  targetingSource: TargetingVersionSource
  priority?: 'low' | 'normal' | 'high'
}

export interface UpdateCampaignInput {
  name?: string
  description?: string
  naturalLanguageRequirement?: string
  targeting?: CampaignTargeting
  priority?: 'low' | 'normal' | 'high'
  targetingSource?: TargetingVersionSource
}

export type CampaignAction =
  | 'create'
  | 'edit'
  | 'activate'
  | 'pause'
  | 'resume'
  | 'duplicate'
  | 'archive'
  | 'restore'

export function analysisToTargeting(analysis: CampaignAnalysis): CampaignTargeting {
  return {
    targetIndustries: [...analysis.targetIndustry],
    targetBusinessTypes: [...analysis.targetBusinessTypes],
    targetLeadTypes: [...analysis.targetLeadTypes],
    products: [...analysis.products],
    services: [...analysis.services],
    countries: [...analysis.countries],
    states: [...analysis.states],
    cities: [...analysis.cities],
    locations: [...analysis.locations],
    includeKeywords: [...analysis.includeKeywords],
    excludeKeywords: [...analysis.excludeKeywords],
    idealCustomerProfile: analysis.idealCustomerProfile,
    qualificationCriteria: [...analysis.qualificationCriteria],
    exclusionCriteria: [...analysis.exclusionCriteria],
    dailyLeadPreference: 'standard',
    customDailyLeadPreference: null,
    autoDiscoveryEnabled: true,
    discoveryFrequency: 'manual',
  }
}
