import type { EntityStatus, ISODateString, Timestamps, UUID } from './common'

export interface BusinessProfile extends Timestamps {
  id: UUID
  tenantId: UUID
  name: string
  businessType: string
  industry: string
  description: string
  products: string[]
  services: string[]
  website: string | null
  email: string | null
  phone: string | null
  address: string | null
  city: string | null
  state: string | null
  country: string | null
  postalCode: string | null
  targetMarket: string | null
  logoUrl: string | null
  status: EntityStatus
  archivedAt: ISODateString | null
}

export interface BusinessListItem extends BusinessProfile {
  campaignCount: number
  leadCount: number
}

export interface CreateBusinessInput {
  name: string
  businessType: string
  industry: string
  country: string
  description?: string
  products?: string[]
  services?: string[]
  website?: string | null
  email?: string | null
  phone?: string | null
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
}
