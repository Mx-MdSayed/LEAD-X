import type { LeadDataProvider, BusinessSearchQuery, ContactSearchResult } from './types'
import type { LeadDiscoveryRequest, LeadDiscoveryResponse, RawLeadRecord } from '@/types'
import { leadProviderConfig } from '@/config/leadProvider'

function delay(ms = 280): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/**
 * Development-only mock catalog.
 * All records are fictional, labeled MOCK_PROVIDER, and use synthetic contacts.
 */
const MOCK_CATALOG: RawLeadRecord[] = [
  {
    externalId: 'mock_cos_001',
    source: 'MOCK_PROVIDER',
    businessName: 'Demo Cosmetics Distributor 01',
    businessType: 'Distributor',
    industry: 'Cosmetics',
    description: 'Mock wholesale cosmetics distributor for development.',
    website: 'https://mock.leadx.local/demo-cosmetics-01',
    phone: '+91 90000 10001',
    email: 'demo01@example.test',
    address: 'Park Street',
    city: 'Kolkata',
    state: 'West Bengal',
    country: 'India',
    postalCode: '700016',
    latitude: 22.55,
    longitude: 88.35,
    sourceUrl: null,
    categories: ['cosmetics', 'distributor'],
    rawMetadata: { fixture: 'complete' },
    isMock: true,
  },
  {
    externalId: 'mock_cos_002',
    source: 'MOCK_PROVIDER',
    businessName: 'Demo Beauty Wholesale Hub',
    businessType: 'Wholesaler',
    industry: 'Cosmetics',
    description: 'Missing email fixture.',
    website: 'https://mock.leadx.local/demo-beauty-hub',
    phone: '+91 90000 10002',
    email: null,
    address: null,
    city: 'Kolkata',
    state: 'West Bengal',
    country: 'India',
    postalCode: null,
    latitude: null,
    longitude: null,
    sourceUrl: null,
    categories: ['beauty', 'wholesale'],
    rawMetadata: { fixture: 'missing_email' },
    isMock: true,
  },
  {
    externalId: 'mock_cos_003',
    source: 'MOCK_PROVIDER',
    businessName: 'Demo Super Stockist WB',
    businessType: 'Super Stockist',
    industry: 'Cosmetics',
    description: 'Missing phone fixture.',
    website: 'https://mock.leadx.local/demo-super-stockist',
    phone: null,
    email: 'stockist@example.test',
    address: null,
    city: 'Siliguri',
    state: 'West Bengal',
    country: 'India',
    postalCode: null,
    latitude: null,
    longitude: null,
    sourceUrl: null,
    categories: ['cosmetics', 'super stockist'],
    rawMetadata: { fixture: 'missing_phone' },
    isMock: true,
  },
  {
    externalId: 'mock_cos_004',
    source: 'MOCK_PROVIDER',
    businessName: 'Demo FMCG Retailer North',
    businessType: 'Retailer',
    industry: 'FMCG',
    description: 'Missing website fixture.',
    website: null,
    phone: '+91 90000 10004',
    email: 'retail@example.test',
    address: null,
    city: 'Durgapur',
    state: 'West Bengal',
    country: 'India',
    postalCode: null,
    latitude: null,
    longitude: null,
    sourceUrl: null,
    categories: ['fmcg', 'retail'],
    rawMetadata: { fixture: 'missing_website' },
    isMock: true,
  },
  {
    // Exact duplicate of mock_cos_001 by external id collision scenario (same ext id reused)
    externalId: 'mock_cos_001_dup',
    source: 'MOCK_PROVIDER',
    businessName: 'Demo Cosmetics Distributor 01',
    businessType: 'Distributor',
    industry: 'Cosmetics',
    description: 'Duplicate business fixture (same name + website domain).',
    website: 'https://mock.leadx.local/demo-cosmetics-01',
    phone: '+91 90000 10001',
    email: 'demo01@example.test',
    address: 'Park Street',
    city: 'Kolkata',
    state: 'West Bengal',
    country: 'India',
    postalCode: '700016',
    latitude: null,
    longitude: null,
    sourceUrl: null,
    categories: ['cosmetics', 'distributor'],
    rawMetadata: { fixture: 'duplicate' },
    isMock: true,
  },
  {
    externalId: 'mock_cos_005',
    source: 'MOCK_PROVIDER',
    businessName: 'Demo Cosmetics Distributor 01 Branch',
    businessType: 'Distributor',
    industry: 'Cosmetics',
    description: 'Similar-name business in different location.',
    website: 'https://mock.leadx.local/demo-cosmetics-01-branch',
    phone: '+91 90000 10005',
    email: 'branch@example.test',
    address: null,
    city: 'Howrah',
    state: 'West Bengal',
    country: 'India',
    postalCode: null,
    latitude: null,
    longitude: null,
    sourceUrl: null,
    categories: ['cosmetics'],
    rawMetadata: { fixture: 'similar_name' },
    isMock: true,
  },
  {
    externalId: 'mock_irr_001',
    source: 'MOCK_PROVIDER',
    businessName: 'Demo Coding Bootcamp Kolkata',
    businessType: 'Service Provider',
    industry: 'Education',
    description: 'Irrelevant business fixture for filtering tests.',
    website: 'https://mock.leadx.local/bootcamp',
    phone: null,
    email: 'bootcamp@example.test',
    address: null,
    city: 'Kolkata',
    state: 'West Bengal',
    country: 'India',
    postalCode: null,
    latitude: null,
    longitude: null,
    sourceUrl: null,
    categories: ['training', 'job'],
    rawMetadata: { fixture: 'irrelevant' },
    isMock: true,
  },
  {
    externalId: 'mock_re_001',
    source: 'MOCK_PROVIDER',
    businessName: 'Demo Property Buyer Desk',
    businessType: 'Individual',
    industry: 'Real Estate',
    description: 'Mock real-estate buyer desk.',
    website: null,
    phone: '+91 90000 20001',
    email: 'buyer@example.test',
    address: null,
    city: 'Kolkata',
    state: 'West Bengal',
    country: 'India',
    postalCode: null,
    latitude: null,
    longitude: null,
    sourceUrl: null,
    categories: ['property', 'buyer'],
    rawMetadata: { fixture: 'real_estate' },
    isMock: true,
  },
  {
    externalId: 'mock_re_002',
    source: 'MOCK_PROVIDER',
    businessName: 'Demo Investor Network Kolkata',
    businessType: 'Agency',
    industry: 'Real Estate',
    description: 'Mock investor network.',
    website: 'https://mock.leadx.local/investor-network',
    phone: null,
    email: null,
    address: null,
    city: 'Kolkata',
    state: 'West Bengal',
    country: 'India',
    postalCode: null,
    latitude: null,
    longitude: null,
    sourceUrl: null,
    categories: ['investor'],
    rawMetadata: { fixture: 'missing_contacts' },
    isMock: true,
  },
  {
    externalId: 'mock_it_001',
    source: 'MOCK_PROVIDER',
    businessName: 'Demo SME Web Clients Hub',
    businessType: 'SME',
    industry: 'IT / Software',
    description: 'Mock SME for website services campaigns.',
    website: 'https://mock.leadx.local/sme-web',
    phone: '+91 90000 30001',
    email: 'sme@example.test',
    address: null,
    city: 'Kolkata',
    state: 'West Bengal',
    country: 'India',
    postalCode: null,
    latitude: null,
    longitude: null,
    sourceUrl: null,
    categories: ['sme', 'website'],
    rawMetadata: { fixture: 'it_sme' },
    isMock: true,
  },
]

function matchesQuery(record: RawLeadRecord, query: BusinessSearchQuery): boolean {
  const hay = [
    record.businessName,
    record.industry,
    record.businessType,
    record.description,
    record.city,
    record.state,
    ...(record.categories ?? []),
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()

  const excluded = (query.excludedKeywords ?? []).map((k) => k.toLowerCase())
  if (excluded.some((k) => k && hay.includes(k))) return false

  const locations = (query.locations ?? []).map((l) => l.toLowerCase())
  if (locations.length) {
    const locHay = [record.city, record.state, record.country].filter(Boolean).join(' ').toLowerCase()
    if (!locations.some((l) => locHay.includes(l) || hay.includes(l))) return false
  }

  const industries = (query.industries ?? []).map((i) => i.toLowerCase())
  if (industries.length) {
    if (!industries.some((i) => (record.industry ?? '').toLowerCase().includes(i) || hay.includes(i))) {
      return false
    }
  }

  const businessTypes = (query.businessTypes ?? []).map((b) => b.toLowerCase())
  if (businessTypes.length) {
    if (
      !businessTypes.some(
        (b) => (record.businessType ?? '').toLowerCase().includes(b) || hay.includes(b),
      )
    ) {
      return false
    }
  }

  const keywords = [
    query.query,
    ...(query.keywords ?? []),
    ...(query.leadTypes ?? []),
  ]
    .filter(Boolean)
    .map((k) => k.toLowerCase())

  if (!keywords.length) return true
  return keywords.some((k) => hay.includes(k))
}

/**
 * MockLeadDataProvider — development only.
 * Never presents results as verified real-world businesses.
 */
export class MockLeadDataProvider implements LeadDataProvider {
  readonly name = 'MOCK_PROVIDER'

  async searchBusinesses(query: BusinessSearchQuery): Promise<LeadDiscoveryResponse> {
    const started = Date.now()
    await delay()
    const limit = Math.min(
      query.limit ?? leadProviderConfig.standardDiscoveryLimit,
      leadProviderConfig.maxProviderRecords,
    )
    const matched = MOCK_CATALOG.filter((r) => matchesQuery(r, query))
    const offset = query.cursor ? Number(query.cursor) || 0 : 0
    const slice = matched.slice(offset, offset + limit).map((r) => ({ ...r }))
    const nextOffset = offset + slice.length
    return {
      records: slice,
      totalFound: matched.length,
      nextCursor: nextOffset < matched.length ? String(nextOffset) : null,
      provider: this.name,
      requestId: `mock_req_${crypto.randomUUID()}`,
      executionTimeMs: Date.now() - started,
      hasMore: nextOffset < matched.length,
    }
  }

  async getBusinessDetails(externalId: string): Promise<RawLeadRecord | null> {
    await delay(120)
    return MOCK_CATALOG.find((r) => r.externalId === externalId) ?? null
  }

  async searchContacts(externalId: string): Promise<ContactSearchResult[]> {
    await delay(100)
    const record = MOCK_CATALOG.find((r) => r.externalId === externalId)
    if (!record) return []
    return [
      {
        name: 'Demo Contact',
        email: record.email,
        phone: record.phone,
        title: 'Owner',
      },
    ]
  }

  async normalizeRawRecord(raw: RawLeadRecord): Promise<RawLeadRecord> {
    return {
      ...raw,
      businessName: raw.businessName.trim(),
      email: raw.email?.trim().toLowerCase() ?? null,
      source: 'MOCK_PROVIDER',
      isMock: true,
    }
  }

  async searchByKeyword(keyword: string, limit = 20): Promise<RawLeadRecord[]> {
    const res = await this.searchBusinesses({ query: keyword, limit })
    return res.records
  }

  async searchByLocation(location: string, limit = 20): Promise<RawLeadRecord[]> {
    const res = await this.searchBusinesses({ query: '', locations: [location], limit })
    return res.records
  }

  async searchByIndustry(industry: string, limit = 20): Promise<RawLeadRecord[]> {
    const res = await this.searchBusinesses({ query: '', industries: [industry], limit })
    return res.records
  }

  async searchByBusinessType(businessType: string, limit = 20): Promise<RawLeadRecord[]> {
    const res = await this.searchBusinesses({ query: '', businessTypes: [businessType], limit })
    return res.records
  }

  async discover(request: LeadDiscoveryRequest): Promise<LeadDiscoveryResponse> {
    return this.searchBusinesses({
      query: request.keywords[0] ?? request.leadTypes[0] ?? request.industries[0] ?? '',
      locations: request.locations,
      industries: request.industries,
      businessTypes: request.businessTypes,
      leadTypes: request.leadTypes,
      keywords: request.keywords,
      excludedKeywords: request.excludedKeywords,
      limit: request.limit,
      cursor: request.cursor,
    })
  }
}

/** Exported for unit tests */
export const __mockCatalogForTests = MOCK_CATALOG
