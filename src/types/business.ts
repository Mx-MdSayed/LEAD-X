import type { EntityStatus, ISODateString, Timestamps, UUID } from './common'

export type BusinessStatus = 'active' | 'paused' | 'archived'

export interface BusinessOnboardingStatus {
  profileCompleted: boolean
  offeringsAdded: boolean
  campaignCreated: boolean
  campaignActivated: boolean
}

export interface BusinessCampaignDefaults {
  timezone: string
  defaultDailyLeadLimit: number | null
  defaultNotificationEnabled: boolean
}

export interface BusinessProfile extends Timestamps {
  id: UUID
  tenantId: UUID
  name: string
  /** URL-safe unique-per-tenant slug */
  slug: string
  businessType: string
  /** Free-text when businessType is OTHER */
  businessTypeCustom: string | null
  industry: string
  description: string
  /** @deprecated prefer business_offerings — kept for seed/UI compatibility */
  products: string[]
  /** @deprecated prefer business_offerings */
  services: string[]
  website: string | null
  email: string | null
  phone: string | null
  contactEmail: string | null
  contactPhone: string | null
  address: string | null
  city: string | null
  state: string | null
  country: string | null
  postalCode: string | null
  targetMarket: string | null
  logoUrl: string | null
  status: BusinessStatus
  archivedAt: ISODateString | null
  deletedAt: ISODateString | null
  onboarding: BusinessOnboardingStatus
  campaignDefaults: BusinessCampaignDefaults
}

export interface BusinessListItem extends BusinessProfile {
  campaignCount: number
  activeCampaignCount: number
  leadCount: number
  newLeadCount: number
  qualifiedLeadCount: number
  setupProgress: number
}

export interface BusinessOffering extends Timestamps {
  id: UUID
  tenantId: UUID
  businessId: UUID
  type: 'PRODUCT' | 'SERVICE'
  name: string
  description: string
  category: string | null
  keywords: string[]
  active: boolean
}

export const BUSINESS_MEMBER_ROLES = {
  BUSINESS_ADMIN: 'BUSINESS_ADMIN',
  CAMPAIGN_MANAGER: 'CAMPAIGN_MANAGER',
  SALES_USER: 'SALES_USER',
  VIEWER: 'VIEWER',
} as const

export type BusinessMemberRole =
  (typeof BUSINESS_MEMBER_ROLES)[keyof typeof BUSINESS_MEMBER_ROLES]

/** Prompt 15 access levels for business_memberships */
export const BUSINESS_ACCESS_LEVELS = {
  MANAGE: 'MANAGE',
  EDIT: 'EDIT',
  VIEW: 'VIEW',
} as const

export type BusinessAccessLevel =
  (typeof BUSINESS_ACCESS_LEVELS)[keyof typeof BUSINESS_ACCESS_LEVELS]

export interface BusinessMember extends Timestamps {
  id: UUID
  tenantId: UUID
  businessId: UUID
  userId: UUID
  role: BusinessMemberRole
  accessLevel?: BusinessAccessLevel
  status: EntityStatus | 'invited' | 'suspended'
}

export interface CreateBusinessInput {
  name: string
  businessType: string
  businessTypeCustom?: string | null
  industry: string
  country: string
  description?: string
  products?: string[]
  services?: string[]
  website?: string | null
  email?: string | null
  phone?: string | null
  contactEmail?: string | null
  contactPhone?: string | null
  address?: string | null
  city?: string | null
  state?: string | null
  postalCode?: string | null
  targetMarket?: string | null
}

export type UpdateBusinessInput = Partial<
  Omit<CreateBusinessInput, 'name' | 'businessType' | 'industry' | 'country'>
> & {
  name?: string
  businessType?: string
  industry?: string
  country?: string
  campaignDefaults?: Partial<BusinessCampaignDefaults>
}

/** Campaign-specific association for a canonical lead (M:N ready). */
export interface LeadCampaign extends Timestamps {
  id: UUID
  tenantId: UUID
  businessId: UUID
  leadId: UUID
  campaignId: UUID
  firstDiscoveredAt: ISODateString
  lastSeenAt: ISODateString
  qualificationStatus: string | null
  qualityScore: number | null
  deliveryStatus: string | null
  verificationStatus: string | null
}

export interface BusinessAnalyticsSnapshot {
  businessId: UUID
  businessName: string
  totalCampaigns: number
  activeCampaigns: number
  totalLeads: number
  newLeads: number
  verifiedLeads: number
  qualifiedLeads: number
  averageQualityScore: number | null
  creditsUsed: number
}
