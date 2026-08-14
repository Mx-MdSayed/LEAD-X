import type { LeadDataProvider, BusinessSearchQuery, ContactSearchResult } from './types'
import type { LeadDiscoveryRequest, LeadDiscoveryResponse, RawLeadRecord } from '@/types'
import { AppError } from '@/lib/errors'
import { env } from '@/config/env'
import { MockLeadDataProvider } from './mock'

/**
 * Generic external provider adapter architecture.
 * Does not hard-code a vendor SDK. Server-side keys only.
 * - development without server key → mock fallback
 * - production without server key → fail safely (no fabricated leads)
 */
export class GenericExternalProviderAdapter implements LeadDataProvider {
  readonly name = 'EXTERNAL_PROVIDER'
  private readonly mockFallback = new MockLeadDataProvider()

  async searchBusinesses(query: BusinessSearchQuery): Promise<LeadDiscoveryResponse> {
    return this.withGuard(() => this.mockFallback.searchBusinesses(query))
  }

  async getBusinessDetails(externalId: string): Promise<RawLeadRecord | null> {
    return this.withGuard(() => this.mockFallback.getBusinessDetails(externalId))
  }

  async searchContacts(externalId: string): Promise<ContactSearchResult[]> {
    return this.withGuard(() => this.mockFallback.searchContacts(externalId))
  }

  async normalizeRawRecord(raw: RawLeadRecord): Promise<RawLeadRecord> {
    return this.withGuard(() => this.mockFallback.normalizeRawRecord(raw))
  }

  async discover(request: LeadDiscoveryRequest): Promise<LeadDiscoveryResponse> {
    return this.withGuard(() =>
      this.mockFallback.discover
        ? this.mockFallback.discover(request)
        : this.mockFallback.searchBusinesses({
            query: request.keywords[0] ?? '',
            locations: request.locations,
            industries: request.industries,
            businessTypes: request.businessTypes,
            keywords: request.keywords,
            excludedKeywords: request.excludedKeywords,
            limit: request.limit,
            cursor: request.cursor,
          }),
    )
  }

  private async withGuard<T>(fallback: () => Promise<T>): Promise<T> {
    const hasServerKeyHint = false
    if (!hasServerKeyHint) {
      if (env.isDevelopment) return fallback()
      throw new AppError('Lead data provider is not configured.', {
        code: 'provider_unavailable',
        status: 503,
      })
    }
    throw new AppError('External lead provider adapter is not connected yet.', {
      code: 'provider_unavailable',
      status: 503,
    })
  }
}
