import type { Campaign, CampaignTargeting, DiscoveryStrategy } from '@/types'
import { dateKeyInTimezone } from '@/lib/timezone'

export interface DiscoveryQueryPlan {
  strategy: DiscoveryStrategy | 'primary'
  locations: string[]
  industries: string[]
  businessTypes: string[]
  leadTypes: string[]
  keywords: string[]
  excludedKeywords: string[]
  note: string
}

/**
 * Discovery rotation using only customer-configured targeting.
 * Does not invent locations/keywords outside campaign settings.
 */
export const discoveryStrategyService = {
  buildQueryPlan(campaign: Campaign, runIndex = 0): DiscoveryQueryPlan {
    const t = campaign.targeting
    const mode = campaign.locationExpansionMode ?? 'strict'
    const locations = resolveLocations(t, mode)

    const strategies: DiscoveryStrategy[] = [
      'rotate_keywords',
      'rotate_locations',
      'rotate_business_types',
      'provider_diversification',
    ]
    const strategy = strategies[runIndex % strategies.length]!

    if (strategy === 'rotate_keywords' && t.includeKeywords.length > 1) {
      const kw = t.includeKeywords[runIndex % t.includeKeywords.length]!
      return {
        strategy,
        locations,
        industries: t.targetIndustries,
        businessTypes: t.targetBusinessTypes,
        leadTypes: t.targetLeadTypes,
        keywords: [kw, ...t.includeKeywords.filter((k) => k !== kw)].slice(0, 5),
        excludedKeywords: t.excludeKeywords,
        note: `Rotated primary keyword: ${kw}`,
      }
    }

    if (strategy === 'rotate_locations' && locations.length > 1) {
      const loc = locations[runIndex % locations.length]!
      return {
        strategy,
        locations: [loc, ...locations.filter((l) => l !== loc)],
        industries: t.targetIndustries,
        businessTypes: t.targetBusinessTypes,
        leadTypes: t.targetLeadTypes,
        keywords: t.includeKeywords,
        excludedKeywords: t.excludeKeywords,
        note: `Rotated primary location: ${loc}`,
      }
    }

    if (strategy === 'rotate_business_types' && t.targetBusinessTypes.length > 1) {
      const bt = t.targetBusinessTypes[runIndex % t.targetBusinessTypes.length]!
      return {
        strategy,
        locations,
        industries: t.targetIndustries,
        businessTypes: [bt, ...t.targetBusinessTypes.filter((b) => b !== bt)],
        leadTypes: t.targetLeadTypes,
        keywords: t.includeKeywords,
        excludedKeywords: t.excludeKeywords,
        note: `Rotated business type: ${bt}`,
      }
    }

    return {
      strategy: 'primary',
      locations,
      industries: t.targetIndustries,
      businessTypes: t.targetBusinessTypes,
      leadTypes: t.targetLeadTypes,
      keywords: t.includeKeywords,
      excludedKeywords: t.excludeKeywords,
      note: 'Primary targeting snapshot',
    }
  },

  /** Controlled synonym suggestions — stored separately, never auto-applied. */
  suggestKeywordSynonyms(keywords: string[]): Array<{ from: string; suggestion: string }> {
    const map: Record<string, string[]> = {
      distributor: ['wholesaler', 'super stockist'],
      cosmetics: ['beauty products', 'personal care'],
      buyer: ['purchaser', 'end buyer'],
    }
    const out: Array<{ from: string; suggestion: string }> = []
    for (const kw of keywords) {
      const lower = kw.toLowerCase()
      for (const [key, synonyms] of Object.entries(map)) {
        if (lower.includes(key)) {
          for (const s of synonyms) {
            if (!keywords.some((k) => k.toLowerCase().includes(s))) {
              out.push({ from: kw, suggestion: s })
            }
          }
        }
      }
    }
    return out
  },

  runIndexForCampaign(campaignId: string, timezone: string): number {
    // Stable day-based rotation index
    const key = dateKeyInTimezone(new Date(), timezone)
    let hash = 0
    const s = `${campaignId}:${key}`
    for (let i = 0; i < s.length; i += 1) hash = (hash * 31 + s.charCodeAt(i)) >>> 0
    return hash % 4
  },
}

function resolveLocations(t: CampaignTargeting, mode: string): string[] {
  if (mode === 'strict') {
    // Prefer cities/states explicitly configured; fall back to locations list
    if (t.cities.length) return [...t.cities]
    if (t.states.length) return [...t.states]
    return [...t.locations]
  }
  if (mode === 'region') {
    // Region = states + cities already on campaign — never invent metros
    return [...new Set([...t.cities, ...t.states, ...t.locations])]
  }
  return [...t.locations]
}
