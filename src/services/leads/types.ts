import type {
  LeadDiscoveryRequest,
  LeadDiscoveryResponse,
  RawLeadRecord,
} from '@/types'

export interface BusinessSearchQuery {
  query: string
  locations?: string[]
  industries?: string[]
  businessTypes?: string[]
  leadTypes?: string[]
  keywords?: string[]
  excludedKeywords?: string[]
  limit?: number
  cursor?: string | null
}

export interface ContactSearchResult {
  name: string | null
  email: string | null
  phone: string | null
  title: string | null
}

/**
 * Generic lead data provider abstraction.
 * LeadX must never depend on a single vendor SDK.
 */
export interface LeadDataProvider {
  readonly name: string

  searchBusinesses(query: BusinessSearchQuery): Promise<LeadDiscoveryResponse>
  searchContacts(externalId: string): Promise<ContactSearchResult[]>
  getBusinessDetails(externalId: string): Promise<RawLeadRecord | null>
  normalizeRawRecord(raw: RawLeadRecord): Promise<RawLeadRecord>

  searchByKeyword?(keyword: string, limit?: number): Promise<RawLeadRecord[]>
  searchByLocation?(location: string, limit?: number): Promise<RawLeadRecord[]>
  searchByIndustry?(industry: string, limit?: number): Promise<RawLeadRecord[]>
  searchByBusinessType?(businessType: string, limit?: number): Promise<RawLeadRecord[]>

  /** Execute a full discovery request built by leadDiscoveryService */
  discover?(request: LeadDiscoveryRequest): Promise<LeadDiscoveryResponse>
}
