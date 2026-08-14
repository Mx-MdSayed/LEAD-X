import type { DiscoveryQuery, DiscoveryRejectionReason, DiscoveryResult } from '@/types/discovery'
import { normalizeKeyword } from './keywordNormalize'
import { leadNormalizationService } from '@/services/leads/leadNormalizationService'

export interface DiscoveryFilterResult {
  accepted: boolean
  reason?: DiscoveryRejectionReason
  matchScore: number
  matched: {
    industry: boolean
    businessType: boolean
    location: boolean
    keyword: boolean
  }
}

/**
 * Local filtering when providers lack negative operators / targeting support.
 */
export const discoveryFilterService = {
  evaluate(result: DiscoveryResult, query: DiscoveryQuery): DiscoveryFilterResult {
    const matched = {
      industry: false,
      businessType: false,
      location: false,
      keyword: false,
    }

    if (!result.businessName?.trim()) {
      return { accepted: false, reason: 'INVALID_DATA', matchScore: 0, matched }
    }

    const hasIdentifier = Boolean(
      result.website || result.phone || result.email || result.address,
    )
    if (!hasIdentifier) {
      return { accepted: false, reason: 'MISSING_IDENTIFIER', matchScore: 0, matched }
    }

    // Excluded keywords — title/description/name
    const haystack = normalizeKeyword(
      [result.businessName, result.description, result.businessType, result.industry]
        .filter(Boolean)
        .join(' '),
    )
    for (const ex of query.excludedKeywords) {
      if (ex && haystack.includes(normalizeKeyword(ex))) {
        return { accepted: false, reason: 'EXCLUDED_KEYWORD', matchScore: 0, matched }
      }
    }

    // Location (strict mode)
    if (query.locationMode === 'strict' && query.locations.length) {
      const locHay = normalizeKeyword(
        [result.city, result.state, result.country, result.normalizedLocation, result.rawLocation]
          .filter(Boolean)
          .join(' '),
      )
      const ok = query.locations.some((loc) => locHay.includes(normalizeKeyword(loc)))
      if (!ok) {
        return { accepted: false, reason: 'LOCATION_MISMATCH', matchScore: 0, matched }
      }
      matched.location = true
    } else if (query.locations.length) {
      const locHay = normalizeKeyword(
        [result.city, result.state, result.country, result.normalizedLocation]
          .filter(Boolean)
          .join(' '),
      )
      matched.location = query.locations.some((loc) => locHay.includes(normalizeKeyword(loc)))
    }

    if (query.industries.length) {
      matched.industry = query.industries.some(
        (i) =>
          normalizeKeyword(result.industry ?? '').includes(normalizeKeyword(i)) ||
          haystack.includes(normalizeKeyword(i)),
      )
      if (query.precision === 'strict' && !matched.industry) {
        return { accepted: false, reason: 'LOW_MATCH', matchScore: 10, matched }
      }
    }

    if (query.businessTypes.length) {
      matched.businessType = query.businessTypes.some(
        (b) =>
          normalizeKeyword(result.businessType ?? '').includes(normalizeKeyword(b)) ||
          haystack.includes(normalizeKeyword(b)),
      )
      if (query.precision === 'strict' && !matched.businessType) {
        return {
          accepted: false,
          reason: 'UNSUPPORTED_BUSINESS_TYPE',
          matchScore: 15,
          matched,
        }
      }
    }

    if (query.keywords.length) {
      matched.keyword = query.keywords.some((k) => haystack.includes(normalizeKeyword(k)))
    }

    let score = 40
    if (matched.industry) score += 20
    if (matched.businessType) score += 20
    if (matched.location) score += 15
    if (matched.keyword) score += 15
    if (leadNormalizationService.extractDomain(result.website)) score += 5

    if (query.precision === 'strict' && score < 60) {
      return { accepted: false, reason: 'LOW_MATCH', matchScore: score, matched }
    }

    return { accepted: true, matchScore: Math.min(100, score), matched }
  },
}
