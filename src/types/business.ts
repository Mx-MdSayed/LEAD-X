import type { EntityStatus, Timestamps, UUID } from './common'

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
}
