import type { ISODateString, Timestamps, UUID } from './common'

export const LEAD_STATUSES = {
  NEW: 'new',
  DISCOVERED: 'discovered',
  IN_REVIEW: 'in_review',
  VERIFIED: 'verified',
  UNVERIFIED: 'unverified',
  REJECTED: 'rejected',
  CONTACTED: 'contacted',
  INTERESTED: 'interested',
  FOLLOW_UP: 'follow_up',
  WON: 'won',
  LOST: 'lost',
  ARCHIVED: 'archived',
} as const

export type LeadStatus = (typeof LEAD_STATUSES)[keyof typeof LEAD_STATUSES]

export const LEAD_VERIFICATION_STATUSES = {
  PENDING: 'pending',
  IN_PROGRESS: 'in_progress',
  VERIFIED: 'verified',
  PARTIALLY_VERIFIED: 'partially_verified',
  FAILED: 'failed',
  UNVERIFIABLE: 'unverifiable',
  EXPIRED: 'expired',
  /** @deprecated prefer unverifiable — retained for Prompt 05 compatibility */
  UNAVAILABLE: 'unavailable',
} as const

export type LeadVerificationStatus =
  (typeof LEAD_VERIFICATION_STATUSES)[keyof typeof LEAD_VERIFICATION_STATUSES]

export const DUPLICATE_MATCH_TYPES = {
  EXACT: 'exact',
  PROBABLE: 'probable',
  POSSIBLE: 'possible',
} as const

export type DuplicateMatchType =
  (typeof DUPLICATE_MATCH_TYPES)[keyof typeof DUPLICATE_MATCH_TYPES]

export const DUPLICATE_STATUSES = {
  PENDING: 'pending',
  MERGED: 'merged',
  DISMISSED: 'dismissed',
} as const

export type DuplicateStatus = (typeof DUPLICATE_STATUSES)[keyof typeof DUPLICATE_STATUSES]

export const DISCOVERY_JOB_STATUSES = {
  QUEUED: 'queued',
  RUNNING: 'running',
  COMPLETED: 'completed',
  PARTIAL: 'partial',
  FAILED: 'failed',
  CANCELLED: 'cancelled',
} as const

export type DiscoveryJobStatus =
  (typeof DISCOVERY_JOB_STATUSES)[keyof typeof DISCOVERY_JOB_STATUSES]

export const DISCOVERY_FREQUENCIES = {
  MANUAL: 'manual',
  DAILY: 'daily',
  WEEKLY: 'weekly',
  CUSTOM: 'custom',
} as const

export type DiscoveryFrequency =
  (typeof DISCOVERY_FREQUENCIES)[keyof typeof DISCOVERY_FREQUENCIES]

/** Provider raw record — incomplete fields are allowed (null). */
export interface RawLeadRecord {
  externalId: string
  source: string
  businessName: string
  businessType: string | null
  industry: string | null
  description: string | null
  website: string | null
  phone: string | null
  email: string | null
  address: string | null
  city: string | null
  state: string | null
  country: string | null
  postalCode: string | null
  latitude: number | null
  longitude: number | null
  sourceUrl: string | null
  categories: string[]
  rawMetadata: Record<string, unknown> | null
  isMock: boolean
}

export interface LeadDiscoveryRequest {
  campaignId: UUID
  /** Derived server-side from auth — never trust client overrides */
  tenantId: UUID
  businessId: UUID
  targetingVersionId: UUID | null
  locations: string[]
  industries: string[]
  businessTypes: string[]
  leadTypes: string[]
  keywords: string[]
  excludedKeywords: string[]
  limit: number
  cursor: string | null
  page: number | null
  provider: string
  preview: boolean
  requestKey: string
}

export interface LeadDiscoveryResponse {
  records: RawLeadRecord[]
  /** Records identified by this discovery operation — not a real-world census */
  totalFound: number
  nextCursor: string | null
  provider: string
  requestId: string
  executionTimeMs: number
  hasMore: boolean
}

export interface Lead extends Timestamps {
  id: UUID
  tenantId: UUID
  businessId: UUID
  campaignId: UUID
  businessName: string
  /** @deprecated alias retained for gradual migration — prefer businessName */
  companyName: string
  contactName: string | null
  description: string | null
  email: string | null
  phone: string | null
  website: string | null
  industry: string | null
  businessType: string | null
  city: string | null
  state: string | null
  country: string | null
  address: string | null
  postalCode: string | null
  latitude: number | null
  longitude: number | null
  sourceProvider: string
  sourceRecordId: string | null
  sourceUrl: string | null
  /** @deprecated use sourceRecordId */
  sourceRef: string | null
  status: LeadStatus
  verificationStatus: LeadVerificationStatus
  /** Overall Lead Quality Score — null until scored (Prompt 06). Distinct from trustScore. */
  qualityScore: number | null
  relevanceScore: number | null
  intentScore: number | null
  qualificationStatus: import('./qualification').QualificationStatus | null
  qualityClassification: import('./qualification').QualityClassification | null
  /**
   * Trust Score 0–100 — data reliability/consistency (Prompt 11).
   * Not conversion probability and not Lead Quality Score.
   */
  trustScore?: number | null
  lastVerifiedAt?: ISODateString | null
  verificationExpiresAt?: ISODateString | null
  freshnessStatus?: import('./verificationTrust').DataFreshnessStatus | null
  duplicateRisk?: import('./verificationTrust').DuplicateRiskLevel | null
  /** Prompt 12 — campaign-fit priority / segment (not Trust) */
  priority?: import('./qualificationEngine').LeadPriority | null
  leadSegment?: import('./qualificationEngine').LeadSegment | null
  qualificationLifecycle?: import('./qualificationEngine').AiQualificationLifecycle | null
  deliveryStatus: import('./delivery').LeadDeliveryStatus
  deliveredAt: ISODateString | null
  isSaved: boolean
  followUpAt: ISODateString | null
  isMock: boolean
  discoveryJobId: UUID | null
}

export interface LeadSourceRecord {
  id: UUID
  leadId: UUID
  tenantId: UUID
  provider: string
  externalId: string | null
  sourceUrl: string | null
  rawMetadata: Record<string, unknown> | null
  fetchedAt: ISODateString
}

/** @deprecated prefer LeadSourceRecord */
export type LeadSource = LeadSourceRecord & Timestamps

export interface LeadDuplicate {
  id: UUID
  tenantId: UUID
  leadId: UUID
  duplicateLeadId: UUID
  matchType: DuplicateMatchType
  confidence: number
  status: DuplicateStatus
  signals: string[]
  createdAt: ISODateString
}

export interface LeadDiscoveryJob {
  id: UUID
  tenantId: UUID
  businessId: UUID
  campaignId: UUID
  targetingVersionId: UUID | null
  provider: string
  status: DiscoveryJobStatus
  requestKey: string
  preview: boolean
  requestedBy: UUID
  startedAt: ISODateString | null
  completedAt: ISODateString | null
  totalFetched: number
  totalNormalized: number
  totalDuplicates: number
  totalNewLeads: number
  errorMessage: string | null
  createdAt: ISODateString
  updatedAt: ISODateString
}

export interface DiscoverySummary {
  jobId: UUID
  recordsFound: number
  normalized: number
  duplicates: number
  newLeads: number
  verification: 'pending'
  provider: string
  preview: boolean
  message: string
}

export interface LeadListFilters {
  businessId?: string | null
  campaignId?: string | null
  industry?: string | null
  businessType?: string | null
  location?: string | null
  status?: LeadStatus | null
  verificationStatus?: LeadVerificationStatus | null
  qualificationStatus?: import('./qualification').QualificationStatus | null
  qualityClassification?: import('./qualification').QualityClassification | null
  qualityMin?: number | null
  qualityMax?: number | null
  trustMin?: number | null
  trustMax?: number | null
  intentMin?: number | null
  confidenceMin?: number | null
  priority?: import('./qualificationEngine').LeadPriority | null
  relevanceMin?: number | null
  source?: string | null
  search?: string | null
  savedOnly?: boolean
  /** New Today — created within campaign/account timezone current day */
  newToday?: boolean
  timezone?: string | null
  deliveryStatus?: import('./delivery').LeadDeliveryStatus | null
  inboxView?:
    | 'all'
    | 'new_today'
    | 'verified'
    | 'qualified'
    | 'high_quality'
    | 'recommended'
    | 'saved'
    | 'viewed'
    | null
  sortBy?:
    | 'newest'
    | 'oldest'
    | 'quality_desc'
    | 'quality_asc'
    | 'relevance_desc'
    | 'verification_desc'
    | 'trust_desc'
    | 'intent_desc'
    | 'confidence_desc'
    | 'recently_verified'
    | null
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
