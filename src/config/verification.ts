import type {
  VerificationCheckType,
  VerificationProfile,
  VerificationProfileId,
  VerificationWeights,
  TrustScoreWeights,
  VerificationSignalType,
  SignalCostMode,
  DeliveryPolicyMode,
  DataFreshnessStatus,
} from '@/types'

/**
 * Verification configuration — Admin-editable foundation.
 * Weights and profiles live here, never hard-coded in UI components.
 */
export const DEFAULT_VERIFICATION_WEIGHTS: VerificationWeights = {
  source: 10,
  businessIdentity: 20,
  location: 15,
  industry: 15,
  website: 10,
  contact: 10,
  domainConsistency: 10,
  duplicateStatus: 10,
}

/** Trust Score weights (Prompt 11) — configurable, never hard-coded in UI */
export const DEFAULT_TRUST_WEIGHTS: TrustScoreWeights = {
  identity: 25,
  contact: 20,
  website: 15,
  location: 15,
  sourceReliability: 10,
  freshness: 10,
  duplicateRiskPenalty: 15,
}

export const VERIFICATION_PROFILES: Record<VerificationProfileId, VerificationProfile> = {
  standard: {
    id: 'standard',
    name: 'Standard',
    description: 'Business identity, source, location, industry, website, and contact signals.',
    requiredChecks: [
      'business_identity',
      'source',
      'location',
      'industry',
      'website',
      'email',
      'phone',
    ],
    optionalChecks: ['business_type', 'domain', 'duplicate'],
    minPassedForVerified: 4,
    hardFailChecks: ['business_identity'],
  },
  strict: {
    id: 'strict',
    name: 'Strict',
    description: 'Standard plus domain consistency and duplicate checks.',
    requiredChecks: [
      'business_identity',
      'source',
      'location',
      'industry',
      'website',
      'email',
      'phone',
      'domain',
      'duplicate',
      'business_type',
    ],
    optionalChecks: [],
    minPassedForVerified: 6,
    hardFailChecks: ['business_identity', 'duplicate'],
  },
  enterprise: {
    id: 'enterprise',
    name: 'Enterprise',
    description: 'Configurable enterprise profile (defaults to strict checks).',
    requiredChecks: [
      'business_identity',
      'source',
      'location',
      'industry',
      'website',
      'email',
      'phone',
      'domain',
      'duplicate',
      'business_type',
    ],
    optionalChecks: [],
    minPassedForVerified: 5,
    hardFailChecks: ['business_identity'],
  },
}

/** Example industry policies — required/optional signals (Prompt 11) */
export const EXAMPLE_VERIFICATION_POLICIES: Record<
  string,
  {
    name: string
    minimumScore: number
    requiredSignals: VerificationSignalType[]
    optionalSignals: VerificationSignalType[]
    deliveryPolicy: DeliveryPolicyMode
  }
> = {
  real_estate: {
    name: 'Real Estate',
    minimumScore: 70,
    requiredSignals: ['BUSINESS_IDENTITY', 'LOCATION'],
    optionalSignals: ['WEBSITE', 'PHONE_FORMAT'],
    deliveryPolicy: 'VERIFIED_OR_PARTIAL',
  },
  distributor: {
    name: 'Distributor',
    minimumScore: 70,
    requiredSignals: ['BUSINESS_IDENTITY', 'BUSINESS_CATEGORY'],
    optionalSignals: ['PHONE_FORMAT', 'WEBSITE', 'ADDRESS'],
    deliveryPolicy: 'ONLY_VERIFIED',
  },
  service: {
    name: 'Service',
    minimumScore: 65,
    requiredSignals: ['BUSINESS_IDENTITY', 'BUSINESS_CATEGORY'],
    optionalSignals: ['WEBSITE', 'EMAIL_FORMAT', 'PHONE_FORMAT'],
    deliveryPolicy: 'VERIFIED_OR_PARTIAL',
  },
}

export interface VerificationAdminConfig {
  defaultProfileId: VerificationProfileId
  weights: VerificationWeights
  trustWeights: TrustScoreWeights
  maxRetries: number
  concurrency: number
  /** Per-tenant verification jobs per minute */
  tenantRateLimitPerMinute: number
  /** Per-user verification jobs per minute */
  userRateLimitPerMinute: number
  freshnessDays: {
    website: number
    business: number
    contact: number
  }
  /** Data freshness thresholds (days) — configurable */
  freshnessThresholds: {
    freshMaxDays: number
    recentMaxDays: number
  }
  /** Days until verification evidence expires */
  verificationExpiryDays: number
  /** Minimum verification score for VERIFIED — score alone is insufficient */
  minimumVerificationScore: number
  defaultDeliveryPolicy: DeliveryPolicyMode
  estimatedCreditsPerLead: number
  /** Per-signal cost mode — FREE vs CREDIT_BASED (not hard-coded amounts) */
  signalCostModes: Partial<Record<VerificationSignalType, SignalCostMode>>
  /** Historical source reliability 0–100 — not genuineness */
  sourceReliabilityScores: Record<string, number>
  disposableEmailDomains: string[]
  /** Daily/monthly verification limits (plan-enforced foundation) */
  defaultDailyVerificationLimit: number
  defaultMonthlyVerificationLimit: number
}

export const verificationAdminConfig: VerificationAdminConfig = {
  defaultProfileId: 'standard',
  weights: { ...DEFAULT_VERIFICATION_WEIGHTS },
  trustWeights: { ...DEFAULT_TRUST_WEIGHTS },
  maxRetries: 3,
  concurrency: 3,
  tenantRateLimitPerMinute: 60,
  userRateLimitPerMinute: 20,
  freshnessDays: {
    website: 30,
    business: 30,
    contact: 15,
  },
  freshnessThresholds: {
    freshMaxDays: 30,
    recentMaxDays: 90,
  },
  verificationExpiryDays: 90,
  minimumVerificationScore: 70,
  defaultDeliveryPolicy: 'VERIFIED_OR_PARTIAL',
  estimatedCreditsPerLead: 1,
  signalCostModes: {
    BUSINESS_IDENTITY: 'FREE',
    WEBSITE: 'FREE',
    PHONE_FORMAT: 'FREE',
    EMAIL_FORMAT: 'FREE',
    ADDRESS: 'FREE',
    LOCATION: 'FREE',
    BUSINESS_CATEGORY: 'FREE',
    SOURCE_RELIABILITY: 'FREE',
    DATA_FRESHNESS: 'FREE',
    DUPLICATE_RISK: 'FREE',
    PHONE_REACHABILITY: 'CREDIT_BASED',
    EMAIL_DELIVERABILITY: 'CREDIT_BASED',
  },
  sourceReliabilityScores: {
    MOCK_PROVIDER: 60,
    USER_IMPORT: 70,
    EXTERNAL: 75,
    CSV_IMPORT: 65,
    MANUAL: 80,
  },
  disposableEmailDomains: [
    'mailinator.com',
    'tempmail.com',
    'guerrillamail.com',
    '10minutemail.com',
    'example.test',
    'leadx.local',
  ],
  defaultDailyVerificationLimit: 200,
  defaultMonthlyVerificationLimit: 2000,
}

export function getVerificationProfile(id?: VerificationProfileId | null): VerificationProfile {
  return VERIFICATION_PROFILES[id ?? verificationAdminConfig.defaultProfileId]
}

export function allProfileChecks(profile: VerificationProfile): VerificationCheckType[] {
  return [...new Set([...profile.requiredChecks, ...profile.optionalChecks])]
}

export function classifyFreshness(daysSince: number | null): DataFreshnessStatus {
  if (daysSince == null || Number.isNaN(daysSince)) return 'UNKNOWN'
  const { freshMaxDays, recentMaxDays } = verificationAdminConfig.freshnessThresholds
  if (daysSince <= freshMaxDays) return 'FRESH'
  if (daysSince <= recentMaxDays) return 'RECENT'
  return 'STALE'
}

export function getSourceReliabilityScore(provider: string): number {
  const key = Object.keys(verificationAdminConfig.sourceReliabilityScores).find(
    (k) => k.toLowerCase() === provider.toLowerCase(),
  )
  return key ? verificationAdminConfig.sourceReliabilityScores[key]! : 50
}
