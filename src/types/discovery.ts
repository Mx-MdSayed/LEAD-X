import type { ISODateString, Timestamps, UUID } from './common'

export type DiscoveryPrecisionMode = 'broad' | 'balanced' | 'strict'

export type DiscoveryProviderCategory =
  | 'SEARCH_API'
  | 'BUSINESS_DIRECTORY'
  | 'PUBLIC_DATASET'
  | 'USER_IMPORT'
  | 'CRM'
  | 'CUSTOM_API'

export type DiscoveryRejectionReason =
  | 'DUPLICATE'
  | 'LOCATION_MISMATCH'
  | 'EXCLUDED_KEYWORD'
  | 'INVALID_DATA'
  | 'UNSUPPORTED_BUSINESS_TYPE'
  | 'LOW_MATCH'
  | 'PROVIDER_ERROR'
  | 'MISSING_IDENTIFIER'
  | 'BUDGET_EXCEEDED'

export interface DiscoveryQuery {
  keywords: string[]
  industry: string | null
  businessType: string | null
  industries: string[]
  businessTypes: string[]
  leadTypes: string[]
  location: string | null
  country: string | null
  state: string | null
  city: string | null
  locations: string[]
  products: string[]
  services: string[]
  excludedKeywords: string[]
  language: string
  additionalCriteria: Record<string, unknown>
  locationMode: 'strict' | 'region' | 'custom'
  precision: DiscoveryPrecisionMode
  queryHash: string
}

export interface DiscoveryResult {
  provider: string
  sourceId: string | null
  externalId: string
  businessName: string
  contactName: string | null
  phone: string | null
  email: string | null
  website: string | null
  address: string | null
  city: string | null
  state: string | null
  country: string | null
  industry: string | null
  businessType: string | null
  description: string | null
  sourceUrl: string | null
  rawLocation: string | null
  normalizedLocation: string | null
  rawMetadata: Record<string, unknown> | null
  discoveredAt: ISODateString
  discoveryMatchScore: number | null
  isMock: boolean
}

export interface LeadDiscoveryProviderCapabilities {
  categories: DiscoveryProviderCategory[]
  supportsNegativeKeywords: boolean
  supportsPagination: 'page' | 'cursor' | 'none'
  supportsLocations: boolean
  supportsBusinessTypes: boolean
}

export interface LeadDiscoveryProviderRateLimit {
  requests: number
  windowMs: number
  remaining: number
  resetAt: ISODateString | null
}

/** Extended discovery provider — wraps/augments LeadDataProvider. */
export interface LeadDiscoveryProvider {
  readonly name: string
  readonly category: DiscoveryProviderCategory
  search(query: DiscoveryQuery, options?: {
    limit?: number
    cursor?: string | null
    page?: number
  }): Promise<{
    results: DiscoveryResult[]
    nextCursor: string | null
    page: number | null
  }>
  getCapabilities(): LeadDiscoveryProviderCapabilities
  getRateLimit(): LeadDiscoveryProviderRateLimit
  getEstimatedCost(limit: number): number
  validateConfiguration(): Promise<{
    status: 'connected' | 'failed' | 'invalid_credentials' | 'rate_limited' | 'unsupported'
    message: string
  }>
}

export interface DiscoveryProviderConfig extends Timestamps {
  id: UUID
  provider: string
  tenantId: UUID | null
  status: 'active' | 'disabled' | 'error'
  /** Non-secret public configuration only */
  configuration: Record<string, unknown>
  /** Masked secret indicator — never store raw secrets in frontend seed */
  hasSecret: boolean
  dailyLimit: number | null
  monthlyLimit: number | null
  enabled: boolean
  category: DiscoveryProviderCategory
}

export interface LeadCanonicalSource extends Timestamps {
  id: UUID
  leadId: UUID
  tenantId: UUID
  businessId: UUID
  provider: string
  externalId: string | null
  sourceUrl: string | null
  sourceName: string
  firstSeenAt: ISODateString
  lastSeenAt: ISODateString
  metadata: Record<string, unknown> | null
}

export interface LeadFieldSource {
  id: UUID
  leadId: UUID
  tenantId: UUID
  fieldName: string
  valueHash: string
  sourceId: UUID | null
  source: string
  observedAt: ISODateString
}

export interface LeadDiscoveryHistoryEntry {
  id: UUID
  leadId: UUID
  campaignId: UUID
  tenantId: UUID
  provider: string
  externalId: string | null
  queryHash: string
  discoveredAt: ISODateString
}

export interface ProviderSearchState extends Timestamps {
  id: UUID
  campaignId: UUID
  tenantId: UUID
  provider: string
  queryHash: string
  cursor: string | null
  lastSuccessfulRunAt: ISODateString | null
}

export interface LeadImportBatch extends Timestamps {
  id: UUID
  tenantId: UUID
  businessId: UUID
  campaignId: UUID | null
  fileName: string
  totalRows: number
  processedRows: number
  importedRows: number
  duplicateRows: number
  rejectedRows: number
  status: 'queued' | 'running' | 'completed' | 'failed' | 'partial'
  errorMessage: string | null
}

export interface DiscoveryRejectionRecord {
  id: UUID
  tenantId: UUID
  campaignId: UUID
  jobId: UUID | null
  provider: string
  reason: DiscoveryRejectionReason
  businessName: string | null
  externalId: string | null
  createdAt: ISODateString
}

export interface ProviderHealthMetrics {
  provider: string
  successRate: number
  failureRate: number
  averageLatencyMs: number
  rateLimitHits: number
  lastSuccessfulRequestAt: ISODateString | null
  totalRequests: number
}

export interface PlatformDiscoveryMetrics {
  totalJobs: number
  successfulJobs: number
  failedJobs: number
  leadsFound: number
  newLeads: number
  duplicates: number
  rejected: number
  providerUsage: Array<{ provider: string; requests: number; records: number }>
  providerHealth: ProviderHealthMetrics[]
}

export interface TargetingPreview {
  industry: string[]
  businessType: string[]
  locations: string[]
  keywords: string[]
  excludedKeywords: string[]
  products: string[]
  services: string[]
  precision: DiscoveryPrecisionMode
  query: DiscoveryQuery
  synonymSuggestions: Array<{ from: string; suggestion: string }>
}
