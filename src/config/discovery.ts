import type { DiscoveryPrecisionMode, DiscoveryRejectionReason } from '@/types/discovery'

export const DISCOVERY_PRECISION_MODES: Array<{
  id: DiscoveryPrecisionMode
  label: string
  description: string
}> = [
  {
    id: 'broad',
    label: 'Broad',
    description: 'More possible matches with lower precision. Not a guaranteed accuracy level.',
  },
  {
    id: 'balanced',
    label: 'Balanced',
    description: 'Default mix of coverage and targeting precision.',
  },
  {
    id: 'strict',
    label: 'Strict',
    description: 'Higher targeting precision. Not a guaranteed accuracy level.',
  },
]

/** Controlled synonym dictionary — never auto-applied without user/campaign configuration. */
export const KEYWORD_SYNONYM_MAP: Record<string, string[]> = {
  'real estate agent': ['property dealer', 'estate broker', 'realty agent'],
  'property dealer': ['real estate agent', 'estate broker'],
  distributor: ['wholesaler', 'stockist', 'super stockist'],
  'super stockist': ['distributor', 'wholesaler'],
  cosmetics: ['beauty products', 'personal care'],
  buyer: ['purchaser', 'end buyer'],
  retailer: ['dealer', 'shop', 'store'],
  manufacturer: ['producer', 'factory'],
}

export const DEFAULT_EXCLUDED_INTENTS = ['jobs', 'career', 'employment', 'internship', 'vacancy']

export const DISCOVERY_REJECTION_REASONS: DiscoveryRejectionReason[] = [
  'DUPLICATE',
  'LOCATION_MISMATCH',
  'EXCLUDED_KEYWORD',
  'INVALID_DATA',
  'UNSUPPORTED_BUSINESS_TYPE',
  'LOW_MATCH',
  'PROVIDER_ERROR',
  'MISSING_IDENTIFIER',
  'BUDGET_EXCEEDED',
]

export const discoveryRuntimeConfig = {
  maxRetries: 2,
  retryableCodes: ['timeout', 'rate_limited', 'network_error'] as string[],
  nonRetryableCodes: [
    'invalid_credentials',
    'forbidden',
    'validation_failed',
    'provider_unavailable',
    'unsupported',
  ] as string[],
  maxDiscoveryFetchMultiplier: 2,
  minIdentifierRequired: true,
}

export function hashDiscoveryQuery(parts: Record<string, unknown>): string {
  const normalized = JSON.stringify(parts, Object.keys(parts).sort())
  let hash = 0
  for (let i = 0; i < normalized.length; i++) {
    hash = (hash << 5) - hash + normalized.charCodeAt(i)
    hash |= 0
  }
  return `qh_${Math.abs(hash).toString(16)}`
}
