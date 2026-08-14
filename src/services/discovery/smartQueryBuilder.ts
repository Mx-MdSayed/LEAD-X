import type { Campaign, CampaignTargeting } from '@/types'
import type { DiscoveryPrecisionMode, DiscoveryQuery, TargetingPreview } from '@/types/discovery'
import { hashDiscoveryQuery } from '@/config/discovery'
import { keywordSynonymService } from './keywordSynonymService'
import { normalizeKeyword } from './keywordNormalize'

function firstOrNull(values: string[]): string | null {
  return values[0] ?? null
}

function resolveLocations(
  targeting: CampaignTargeting,
  mode: 'strict' | 'region' | 'custom',
): string[] {
  if (mode === 'strict') {
    if (targeting.cities.length) return targeting.cities.slice(0, 1)
    if (targeting.states.length) return targeting.states.slice(0, 1)
    if (targeting.locations.length) return targeting.locations.slice(0, 1)
    return []
  }
  if (mode === 'region') {
    return [...new Set([...targeting.cities, ...targeting.states, ...targeting.locations])]
  }
  return [...targeting.locations]
}

function parseLocationParts(locations: string[]): {
  country: string | null
  state: string | null
  city: string | null
} {
  const joined = locations.join(' ')
  const country = /india/i.test(joined)
    ? 'India'
    : null
  const state =
    locations.find((l) => /bengal|maharashtra|karnataka|delhi|gujarat/i.test(l)) ?? null
  const city =
    locations.find((l) =>
      /kolkata|calcutta|mumbai|delhi|bangalore|bengaluru|chennai|hyderabad/i.test(l),
    ) ?? null
  return { country, state, city }
}

/**
 * Builds DiscoveryQuery from campaign targeting only.
 * Does not silently invent unrelated targeting.
 */
export const smartQueryBuilder = {
  buildFromTargeting(
    targeting: CampaignTargeting,
    options?: {
      locationMode?: 'strict' | 'region' | 'custom'
      precision?: DiscoveryPrecisionMode
      products?: string[]
      services?: string[]
      applyConfiguredSynonyms?: string[]
      locationOverrides?: string[]
      keywordOverrides?: string[]
    },
  ): DiscoveryQuery {
    const locationMode = options?.locationMode ?? 'strict'
    const precision = options?.precision ?? 'balanced'
    const locations =
      options?.locationOverrides ?? resolveLocations(targeting, locationMode)

    const baseKeywords = options?.keywordOverrides ?? targeting.includeKeywords
    const keywords = [
      ...baseKeywords.map(normalizeKeyword),
      ...(options?.applyConfiguredSynonyms ?? []).map(normalizeKeyword),
    ].filter(Boolean)

    const uniqueKeywords = [...new Set(keywords.filter((k) => k.length > 0))]
    const { country, state, city } = parseLocationParts(locations)
    const industries = [...targeting.targetIndustries]
    const businessTypes = [...targeting.targetBusinessTypes]
    const leadTypes = [...targeting.targetLeadTypes]
    const excluded = targeting.excludeKeywords.map(normalizeKeyword).filter(Boolean)
    const products = options?.products ?? [...targeting.products]
    const services = options?.services ?? [...targeting.services]

    const parts = {
      keywords: uniqueKeywords,
      industries,
      businessTypes,
      leadTypes,
      locations,
      excluded,
      precision,
      locationMode,
      products,
      services,
    }

    return {
      keywords: uniqueKeywords,
      industry: firstOrNull(industries),
      businessType: firstOrNull(businessTypes),
      industries,
      businessTypes,
      leadTypes,
      location: firstOrNull(locations),
      country: firstOrNull(targeting.countries) ?? country,
      state: firstOrNull(targeting.states) ?? state,
      city: firstOrNull(targeting.cities) ?? city,
      locations,
      products,
      services,
      excludedKeywords: excluded,
      language: 'en',
      additionalCriteria: {
        leadTypes,
        icp: targeting.idealCustomerProfile || null,
        qualificationCriteria: targeting.qualificationCriteria,
        exclusionCriteria: targeting.exclusionCriteria,
      },
      locationMode,
      precision,
      queryHash: hashDiscoveryQuery(parts),
    }
  },

  buildFromCampaign(
    campaign: Campaign,
    options?: {
      precision?: DiscoveryPrecisionMode
      products?: string[]
      services?: string[]
      keywordOverrides?: string[]
      locationOverrides?: string[]
    },
  ): DiscoveryQuery {
    return this.buildFromTargeting(campaign.targeting, {
      locationMode: campaign.locationExpansionMode ?? 'strict',
      precision: options?.precision ?? 'balanced',
      products: options?.products,
      services: options?.services,
      keywordOverrides: options?.keywordOverrides,
      locationOverrides: options?.locationOverrides,
    })
  },

  suggestBusinessTypeKeywords(businessTypes: string[], industry?: string | null): string[] {
    const out: string[] = []
    const ind = industry?.trim()
    for (const bt of businessTypes) {
      const lower = bt.toLowerCase()
      if (ind) out.push(`${ind} ${lower}`)
      if (lower.includes('distributor')) out.push(`${ind ?? ''} distributor`.trim())
      if (lower.includes('super stockist') || lower.includes('stockist')) {
        out.push(`${ind ?? ''} super stockist`.trim())
      }
      if (lower.includes('real estate') || lower.includes('broker')) {
        out.push('real estate developers', 'property dealers', 'real estate agencies')
      }
      if (lower.includes('service') || lower.includes('agency')) {
        out.push(`${ind ?? 'service'} companies`.trim())
      }
      if (lower.includes('retail') || lower.includes('wholesale')) {
        out.push('wholesale buyers', 'retailers', 'distributors')
      }
    }
    return [...new Set(out.map(normalizeKeyword).filter(Boolean))].slice(0, 12)
  },

  preview(campaign: Campaign): TargetingPreview {
    const query = this.buildFromCampaign(campaign)
    return {
      industry: query.industries,
      businessType: query.businessTypes,
      locations: query.locations,
      keywords: query.keywords,
      excludedKeywords: query.excludedKeywords,
      products: query.products,
      services: query.services,
      precision: query.precision,
      query,
      synonymSuggestions: keywordSynonymService.suggest(query.keywords),
    }
  },
}
