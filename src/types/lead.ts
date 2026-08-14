import type { ISODateString, Timestamps, UUID } from './common'

export const LEAD_STATUSES = {
  NEW: 'new',
  VERIFIED: 'verified',
  CONTACTED: 'contacted',
  INTERESTED: 'interested',
  FOLLOW_UP: 'follow_up',
  NEGOTIATION: 'negotiation',
  WON: 'won',
  LOST: 'lost',
  REJECTED: 'rejected',
  ARCHIVED: 'archived',
} as const

export type LeadStatus = (typeof LEAD_STATUSES)[keyof typeof LEAD_STATUSES]

export interface Lead extends Timestamps {
  id: UUID
  tenantId: UUID
  businessId: UUID
  campaignId: UUID
  companyName: string
  contactName: string | null
  email: string | null
  phone: string | null
  website: string | null
  industry: string | null
  businessType: string | null
  city: string | null
  state: string | null
  country: string | null
  address: string | null
  sourceProvider: string
  sourceRef: string | null
  status: LeadStatus
  isSaved: boolean
  followUpAt: ISODateString | null
  isMock: boolean
}

export interface LeadSource extends Timestamps {
  id: UUID
  leadId: UUID
  provider: string
  externalId: string | null
  rawPayload: Record<string, unknown> | null
  discoveredAt: ISODateString
}

export interface LeadTag extends Timestamps {
  id: UUID
  tenantId: UUID
  businessId: UUID
  name: string
  color: string | null
}

export interface LeadTagAssignment {
  leadId: UUID
  tagId: UUID
  createdAt: ISODateString
}

export interface LeadNote extends Timestamps {
  id: UUID
  leadId: UUID
  tenantId: UUID
  authorUserId: UUID
  body: string
}

export interface LeadActivity extends Timestamps {
  id: UUID
  leadId: UUID
  tenantId: UUID
  actorUserId: UUID | null
  type: string
  summary: string
  metadata: Record<string, unknown> | null
}
