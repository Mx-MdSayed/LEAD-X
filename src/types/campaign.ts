import type { ISODateString, Timestamps, UUID } from './common'

export const CAMPAIGN_STATUSES = {
  DRAFT: 'draft',
  ACTIVE: 'active',
  PAUSED: 'paused',
  ARCHIVED: 'archived',
} as const

export type CampaignStatus = (typeof CAMPAIGN_STATUSES)[keyof typeof CAMPAIGN_STATUSES]

export interface CampaignTargeting {
  targetIndustry: string | null
  targetBusinessType: string | null
  targetLeadType: string | null
  product: string | null
  service: string | null
  locations: string[]
  keywords: string[]
  excludedKeywords: string[]
  idealCustomerProfile: string | null
  qualificationCriteria: string[]
  discoveryCriteria: string[]
  dailyLeadPreference: number | null
}

export interface Campaign extends Timestamps, CampaignTargeting {
  id: UUID
  tenantId: UUID
  businessId: UUID
  name: string
  naturalLanguageRequirement: string
  status: CampaignStatus
  creditsUsed: number
  activatedAt: ISODateString | null
  pausedAt: ISODateString | null
  archivedAt: ISODateString | null
  currentTargetingVersionId: UUID | null
}

export interface CampaignTargetingVersion extends Timestamps {
  id: UUID
  campaignId: UUID
  tenantId: UUID
  businessId: UUID
  version: number
  targeting: CampaignTargeting
  naturalLanguageRequirement: string
  createdBy: UUID
  note: string | null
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
