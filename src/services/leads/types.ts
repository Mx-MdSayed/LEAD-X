import type { Lead } from '@/types'

export interface BusinessSearchQuery {
  query: string
  locations?: string[]
  industry?: string
  businessType?: string
  limit?: number
}

export interface BusinessSearchResult {
  externalId: string
  companyName: string
  industry: string | null
  businessType: string | null
  city: string | null
  state: string | null
  country: string | null
  website: string | null
  phone: string | null
  email: string | null
  address: string | null
  sourceProvider: string
}

export interface ContactSearchResult {
  name: string | null
  email: string | null
  phone: string | null
  title: string | null
}

export interface LeadDataProvider {
  searchBusinesses(query: BusinessSearchQuery): Promise<BusinessSearchResult[]>
  getBusinessDetails(externalId: string): Promise<BusinessSearchResult | null>
  searchContacts(externalId: string): Promise<ContactSearchResult[]>
  normalizeLead(raw: BusinessSearchResult): Promise<Partial<Lead>>
  verifyLead(lead: Partial<Lead>): Promise<{
    valid: boolean
    notes: string[]
  }>
}
