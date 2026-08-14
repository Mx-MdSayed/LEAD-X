import type {
  VerificationCheckType,
  VerificationProfile,
  VerificationProfileId,
  VerificationWeights,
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

export interface VerificationAdminConfig {
  defaultProfileId: VerificationProfileId
  weights: VerificationWeights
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
  estimatedCreditsPerLead: number
  disposableEmailDomains: string[]
}

export const verificationAdminConfig: VerificationAdminConfig = {
  defaultProfileId: 'standard',
  weights: { ...DEFAULT_VERIFICATION_WEIGHTS },
  maxRetries: 3,
  concurrency: 3,
  tenantRateLimitPerMinute: 60,
  userRateLimitPerMinute: 20,
  freshnessDays: {
    website: 30,
    business: 30,
    contact: 15,
  },
  estimatedCreditsPerLead: 1,
  disposableEmailDomains: [
    'mailinator.com',
    'tempmail.com',
    'guerrillamail.com',
    '10minutemail.com',
    'example.test',
    'leadx.local',
  ],
}

export function getVerificationProfile(id?: VerificationProfileId | null): VerificationProfile {
  return VERIFICATION_PROFILES[id ?? verificationAdminConfig.defaultProfileId]
}

export function allProfileChecks(profile: VerificationProfile): VerificationCheckType[] {
  return [...new Set([...profile.requiredChecks, ...profile.optionalChecks])]
}
