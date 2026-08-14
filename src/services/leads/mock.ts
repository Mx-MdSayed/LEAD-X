import type {
  BusinessSearchQuery,
  BusinessSearchResult,
  ContactSearchResult,
  LeadDataProvider,
} from './types'
import type { Lead } from '@/types'

/**
 * Mock lead data provider.
 * Returns clearly labeled mock records for development only.
 * Never presents fabricated businesses as production leads.
 */
export class MockLeadDataProvider implements LeadDataProvider {
  async searchBusinesses(query: BusinessSearchQuery): Promise<BusinessSearchResult[]> {
    const limit = query.limit ?? 5
    return Array.from({ length: Math.min(limit, 3) }, (_, index) => ({
      externalId: `mock_biz_${index + 1}`,
      companyName: `[MOCK] ${query.query || 'Sample'} Business ${index + 1}`,
      industry: query.industry ?? 'General',
      businessType: query.businessType ?? 'Business',
      city: query.locations?.[0] ?? 'Kolkata',
      state: 'West Bengal',
      country: 'India',
      website: `https://mock.leadx.local/biz-${index + 1}`,
      phone: null,
      email: `mock${index + 1}@leadx.local`,
      address: null,
      sourceProvider: 'mock',
    }))
  }

  async getBusinessDetails(externalId: string): Promise<BusinessSearchResult | null> {
    return {
      externalId,
      companyName: `[MOCK] Business ${externalId}`,
      industry: 'General',
      businessType: 'Business',
      city: 'Kolkata',
      state: 'West Bengal',
      country: 'India',
      website: `https://mock.leadx.local/${externalId}`,
      phone: null,
      email: null,
      address: null,
      sourceProvider: 'mock',
    }
  }

  async searchContacts(externalId: string): Promise<ContactSearchResult[]> {
    return [
      {
        name: 'Mock Contact',
        email: `contact+${externalId}@leadx.local`,
        phone: null,
        title: 'Owner',
      },
    ]
  }

  async normalizeLead(raw: BusinessSearchResult): Promise<Partial<Lead>> {
    return {
      companyName: raw.companyName,
      email: raw.email,
      phone: raw.phone,
      website: raw.website,
      industry: raw.industry,
      businessType: raw.businessType,
      city: raw.city,
      state: raw.state,
      country: raw.country,
      address: raw.address,
      sourceProvider: 'mock',
      sourceRef: raw.externalId,
      isMock: true,
      status: 'new',
    }
  }

  async verifyLead(lead: Partial<Lead>): Promise<{ valid: boolean; notes: string[] }> {
    const notes: string[] = []
    if (!lead.companyName) notes.push('Missing company name')
    if (!lead.email && !lead.phone && !lead.website) {
      notes.push('No contact channels present')
    }
    notes.push('Mock verification only — not a production authenticity check')
    return { valid: Boolean(lead.companyName), notes }
  }
}
