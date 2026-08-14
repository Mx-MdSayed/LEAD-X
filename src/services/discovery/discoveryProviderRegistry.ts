import type {
  DiscoveryQuery,
  DiscoveryResult,
  LeadDiscoveryProvider,
  LeadDiscoveryProviderCapabilities,
  LeadDiscoveryProviderRateLimit,
  DiscoveryProviderConfig,
} from '@/types/discovery'
import type { LeadDiscoveryRequest, LeadDiscoveryResponse, RawLeadRecord } from '@/types'
import { MockLeadDataProvider } from '@/services/leads/mock'
import { GenericExternalProviderAdapter } from '@/services/leads/external'
import { env } from '@/config/env'
import { leadProviderConfig } from '@/config/leadProvider'
import { seedData } from '@/data/seed'
import { AppError } from '@/lib/errors'
import { leadIdentityService } from './leadIdentityService'

function rawToDiscoveryResult(raw: RawLeadRecord, provider: string): DiscoveryResult {
  const loc = [raw.city, raw.state, raw.country].filter(Boolean).join(', ')
  const { rawLocation, normalizedLocation } = leadIdentityService.normalizeLocation(loc || raw.address)
  return {
    provider,
    sourceId: null,
    externalId: raw.externalId,
    businessName: raw.businessName,
    contactName: null,
    phone: raw.phone,
    email: raw.email,
    website: raw.website,
    address: raw.address,
    city: raw.city,
    state: raw.state,
    country: raw.country,
    industry: raw.industry,
    businessType: raw.businessType,
    description: raw.description,
    sourceUrl: raw.sourceUrl,
    rawLocation,
    normalizedLocation,
    rawMetadata: raw.rawMetadata,
    discoveredAt: new Date().toISOString(),
    discoveryMatchScore: null,
    isMock: raw.isMock,
  }
}

function queryToBusinessSearch(query: DiscoveryQuery, limit?: number) {
  return {
    query: [...query.keywords, query.industry, query.businessType].filter(Boolean).join(' '),
    locations: query.locations,
    industries: query.industries,
    businessTypes: query.businessTypes,
    leadTypes: query.leadTypes,
    keywords: query.keywords,
    excludedKeywords: query.excludedKeywords,
    limit,
    cursor: null as string | null,
  }
}

class MockDiscoveryProviderAdapter implements LeadDiscoveryProvider {
  readonly name = 'MOCK_PROVIDER'
  readonly category = 'BUSINESS_DIRECTORY' as const
  private readonly inner = new MockLeadDataProvider()
  private remaining = 30
  private resetAt: string | null = null

  async search(query: DiscoveryQuery, options?: { limit?: number; cursor?: string | null }) {
    if (env.appEnv === 'production') {
      throw new AppError('Mock discovery provider is not allowed in production.', {
        code: 'provider_unavailable',
        status: 500,
      })
    }
    const response = await this.inner.searchBusinesses(
      queryToBusinessSearch(query, options?.limit),
    )
    this.remaining = Math.max(0, this.remaining - 1)
    return {
      results: response.records.map((r: RawLeadRecord) => rawToDiscoveryResult(r, this.name)),
      nextCursor: response.nextCursor,
      page: null,
    }
  }

  getCapabilities(): LeadDiscoveryProviderCapabilities {
    return {
      categories: ['BUSINESS_DIRECTORY', 'PUBLIC_DATASET'],
      supportsNegativeKeywords: true,
      supportsPagination: 'cursor',
      supportsLocations: true,
      supportsBusinessTypes: true,
    }
  }

  getRateLimit(): LeadDiscoveryProviderRateLimit {
    return {
      requests: 30,
      windowMs: 60_000,
      remaining: this.remaining,
      resetAt: this.resetAt,
    }
  }

  getEstimatedCost(limit: number): number {
    void limit
    return 0
  }

  async validateConfiguration() {
    return { status: 'connected' as const, message: 'Mock provider ready (development only).' }
  }
}

class ExternalDiscoveryProviderAdapter implements LeadDiscoveryProvider {
  readonly name = 'EXTERNAL_PROVIDER'
  readonly category = 'SEARCH_API' as const
  private readonly inner = new GenericExternalProviderAdapter()

  async search(query: DiscoveryQuery, options?: { limit?: number }) {
    // Uses existing adapter — falls back to mock in dev without server key
    const response = await this.inner.searchBusinesses(
      queryToBusinessSearch(query, options?.limit),
    )
    return {
      results: response.records.map((r: RawLeadRecord) => rawToDiscoveryResult(r, this.name)),
      nextCursor: response.nextCursor,
      page: null,
    }
  }

  getCapabilities(): LeadDiscoveryProviderCapabilities {
    return {
      categories: ['SEARCH_API', 'CUSTOM_API'],
      supportsNegativeKeywords: false,
      supportsPagination: 'page',
      supportsLocations: true,
      supportsBusinessTypes: true,
    }
  }

  getRateLimit(): LeadDiscoveryProviderRateLimit {
    return { requests: 20, windowMs: 60_000, remaining: 20, resetAt: null }
  }

  getEstimatedCost(limit: number): number {
    return Math.max(1, Math.ceil(limit / 10))
  }

  async validateConfiguration() {
    if (env.appEnv === 'production' && leadProviderConfig.provider === 'mock') {
      return {
        status: 'unsupported' as const,
        message: 'External provider is not configured for production.',
      }
    }
    // Never expose whether a secret exists in detail
    return {
      status: 'failed' as const,
      message: 'External provider requires server-side credentials (not configured).',
    }
  }
}

class UserImportDiscoveryProvider implements LeadDiscoveryProvider {
  readonly name = 'USER_IMPORT'
  readonly category = 'USER_IMPORT' as const

  async search() {
    return { results: [] as DiscoveryResult[], nextCursor: null, page: null }
  }

  getCapabilities(): LeadDiscoveryProviderCapabilities {
    return {
      categories: ['USER_IMPORT'],
      supportsNegativeKeywords: false,
      supportsPagination: 'none',
      supportsLocations: true,
      supportsBusinessTypes: true,
    }
  }

  getRateLimit(): LeadDiscoveryProviderRateLimit {
    return { requests: 5, windowMs: 60_000, remaining: 5, resetAt: null }
  }

  getEstimatedCost(): number {
    return 0
  }

  async validateConfiguration() {
    return { status: 'connected' as const, message: 'CSV import path is available.' }
  }
}

const registry = new Map<string, LeadDiscoveryProvider>()

function ensureDefaults() {
  if (!registry.size) {
    registry.set('MOCK_PROVIDER', new MockDiscoveryProviderAdapter())
    registry.set('USER_IMPORT', new UserImportDiscoveryProvider())
    if (env.leadProvider === 'real-provider' || env.appEnv !== 'production') {
      registry.set('EXTERNAL_PROVIDER', new ExternalDiscoveryProviderAdapter())
    }
  }
  if (!seedData.discoveryProviderConfigs) {
    seedData.discoveryProviderConfigs = [
      {
        id: 'dpc_mock',
        provider: 'MOCK_PROVIDER',
        tenantId: null,
        status: 'active',
        configuration: { environment: 'development' },
        hasSecret: false,
        dailyLimit: null,
        monthlyLimit: null,
        enabled: true,
        category: 'BUSINESS_DIRECTORY',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
      {
        id: 'dpc_import',
        provider: 'USER_IMPORT',
        tenantId: null,
        status: 'active',
        configuration: { maxRows: 5000 },
        hasSecret: false,
        dailyLimit: null,
        monthlyLimit: null,
        enabled: true,
        category: 'USER_IMPORT',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    ]
  }
}

/**
 * discoveryProviderRegistry — provider-agnostic registration.
 * Do not assume a provider is available unless configured/enabled.
 */
export const discoveryProviderRegistry = {
  register(provider: LeadDiscoveryProvider): void {
    registry.set(provider.name, provider)
  },

  get(name: string): LeadDiscoveryProvider | null {
    ensureDefaults()
    return registry.get(name) ?? null
  },

  list(): LeadDiscoveryProvider[] {
    ensureDefaults()
    return [...registry.values()]
  },

  listAvailable(): LeadDiscoveryProvider[] {
    ensureDefaults()
    const configs = seedData.discoveryProviderConfigs ?? []
    return this.list().filter((p) => {
      const cfg = configs.find((c) => c.provider === p.name)
      if (!cfg) return p.name === 'MOCK_PROVIDER' && env.appEnv !== 'production'
      return cfg.enabled && cfg.status === 'active'
    })
  },

  isAvailable(name: string): boolean {
    return this.listAvailable().some((p) => p.name === name)
  },

  getCapabilities(name: string) {
    return this.get(name)?.getCapabilities() ?? null
  },

  listConfigs(): DiscoveryProviderConfig[] {
    ensureDefaults()
    return [...(seedData.discoveryProviderConfigs ?? [])]
  },

  async testConnection(providerName: string) {
    ensureDefaults()
    const provider = this.get(providerName)
    if (!provider) {
      return { status: 'unsupported' as const, message: 'Unknown provider.' }
    }
    if (!this.isAvailable(providerName) && providerName !== 'MOCK_PROVIDER') {
      return { status: 'failed' as const, message: 'Provider is disabled or not configured.' }
    }
    const result = await provider.validateConfiguration()
    // Never return raw secrets
    return {
      status: result.status,
      message: result.message.replace(/sk_[a-zA-Z0-9]+/g, '[redacted]'),
    }
  },

  /** Convert DiscoveryResult → RawLeadRecord for existing pipeline. */
  toRawLeadRecord(result: DiscoveryResult): RawLeadRecord {
    return {
      externalId: result.externalId,
      source: result.provider,
      businessName: result.businessName,
      businessType: result.businessType,
      industry: result.industry,
      description: result.description,
      website: result.website,
      phone: result.phone,
      email: result.email,
      address: result.address,
      city: result.city,
      state: result.state,
      country: result.country,
      postalCode: null,
      latitude: null,
      longitude: null,
      sourceUrl: result.sourceUrl,
      categories: [],
      rawMetadata: {
        ...(result.rawMetadata ?? {}),
        rawLocation: result.rawLocation,
        normalizedLocation: result.normalizedLocation,
        discoveryMatchScore: result.discoveryMatchScore,
        contactName: result.contactName,
      },
      isMock: result.isMock,
    }
  },

  /** Bridge DiscoveryQuery → existing LeadDiscoveryRequest shape helpers */
  toLegacyRequest(
    query: DiscoveryQuery,
    base: Pick<LeadDiscoveryRequest, 'campaignId' | 'tenantId' | 'businessId'>,
    limit: number,
  ): LeadDiscoveryRequest {
    return {
      campaignId: base.campaignId,
      tenantId: base.tenantId,
      businessId: base.businessId,
      targetingVersionId: null,
      locations: query.locations,
      industries: query.industries,
      businessTypes: query.businessTypes,
      leadTypes: query.leadTypes,
      keywords: query.keywords,
      excludedKeywords: query.excludedKeywords,
      limit,
      cursor: null,
      page: null,
      provider: 'MOCK_PROVIDER',
      preview: false,
      requestKey: query.queryHash,
    }
  },
}

export type { LeadDiscoveryResponse }
