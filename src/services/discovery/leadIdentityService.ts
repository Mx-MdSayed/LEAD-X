import type { Lead, RawLeadRecord } from '@/types'
import { leadDeduplicationService } from '@/services/leads/leadDeduplicationService'

export interface IdentityConfidence {
  score: number
  signals: string[]
  matchType: 'exact' | 'probable' | 'possible' | 'none'
  /** Identity confidence is NOT genuineness or lead quality. */
  disclaimer: string
}

/**
 * leadIdentityService — cross-source identity matching.
 * Separate from Lead Quality Score and verification genuineness claims.
 */
export const leadIdentityService = {
  calculateIdentityConfidence(
    a: Pick<RawLeadRecord, 'businessName' | 'website' | 'phone' | 'email' | 'address' | 'city' | 'externalId'>,
    b: Pick<
      Lead | RawLeadRecord,
      'businessName' | 'website' | 'phone' | 'email' | 'city'
    > & { companyName?: string; sourceRecordId?: string | null; address?: string | null },
  ): IdentityConfidence {
    const disclaimer =
      'Identity confidence estimates whether two records refer to the same business. It is not a genuineness or quality score.'

    const match = leadDeduplicationService.findMatch(a as RawLeadRecord, [
      {
        id: 'candidate',
        businessName: 'businessName' in b ? (b as Lead).businessName ?? '' : (b as RawLeadRecord).businessName,
        companyName: (b as Lead).companyName ?? (b as RawLeadRecord).businessName,
        email: b.email,
        phone: b.phone,
        website: b.website,
        city: b.city,
        state: null,
        sourceRecordId: (b as Lead).sourceRecordId ?? a.externalId,
        sourceRef: null,
      },
    ])

    if (!match) {
      return { score: 0, signals: [], matchType: 'none', disclaimer }
    }

    return {
      score: Math.min(100, match.confidence),
      signals: match.signals,
      matchType: match.matchType,
      disclaimer,
    }
  },

  /** Normalize location aliases without deleting raw value. */
  normalizeLocation(raw: string | null | undefined): {
    rawLocation: string | null
    normalizedLocation: string | null
  } {
    if (!raw?.trim()) return { rawLocation: null, normalizedLocation: null }
    const rawLocation = raw.trim()
    let normalized = rawLocation
      .replace(/\s+/g, ' ')
      .replace(/\bcalcutta\b/gi, 'Kolkata')
      .replace(/\bbengaluru\b/gi, 'Bangalore')
      .replace(/\bw\.?\s*b\.?\b/gi, 'West Bengal')
    // Canonical pair for Kolkata, West Bengal
    if (/kolkata/i.test(normalized) && /west bengal/i.test(normalized)) {
      normalized = 'Kolkata, West Bengal'
    } else if (/^kolkata$/i.test(normalized.trim())) {
      normalized = 'Kolkata'
    }
    return { rawLocation, normalizedLocation: normalized }
  },
}
