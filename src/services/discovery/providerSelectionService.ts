import type { DiscoveryQuery, DiscoveryProviderConfig } from '@/types/discovery'
import { discoveryProviderRegistry } from './discoveryProviderRegistry'
import { seedData } from '@/data/seed'

/**
 * Selects primary + secondary providers based on capability, config, quota, cost.
 */
export const providerSelectionService = {
  selectProviders(input: {
    query: DiscoveryQuery
    preferCategory?: string
  }): { primary: string; secondary: string | null; reason: string } {
    const available = discoveryProviderRegistry.listAvailable().filter((p) => p.name !== 'USER_IMPORT')
    if (!available.length) {
      return { primary: 'MOCK_PROVIDER', secondary: null, reason: 'Fallback to mock (dev).' }
    }

    const scored = available.map((p) => {
      const caps = p.getCapabilities()
      let score = 0
      if (caps.supportsLocations && input.query.locations.length) score += 2
      if (caps.supportsBusinessTypes && input.query.businessTypes.length) score += 2
      if (caps.supportsNegativeKeywords && input.query.excludedKeywords.length) score += 1
      const rl = p.getRateLimit()
      if (rl.remaining > 0) score += 2
      const cost = p.getEstimatedCost(10)
      score += cost === 0 ? 2 : 0
      const cfg = (seedData.discoveryProviderConfigs ?? []).find((c) => c.provider === p.name)
      if (cfg?.enabled) score += 1
      return { name: p.name, score, cost }
    })

    scored.sort((a, b) => b.score - a.score || a.cost - b.cost)
    const primary = scored[0]?.name ?? 'MOCK_PROVIDER'
    const secondary = scored[1]?.name ?? null
    return {
      primary,
      secondary,
      reason: `Selected by capability/quota/cost. primary=${primary}`,
    }
  },

  updateConfig(
    provider: string,
    patch: Partial<Pick<DiscoveryProviderConfig, 'enabled' | 'dailyLimit' | 'monthlyLimit' | 'status'>>,
  ): DiscoveryProviderConfig | null {
    if (!seedData.discoveryProviderConfigs) return null
    const row = seedData.discoveryProviderConfigs.find((c) => c.provider === provider)
    if (!row) return null
    if (patch.enabled !== undefined) row.enabled = patch.enabled
    if (patch.dailyLimit !== undefined) row.dailyLimit = patch.dailyLimit
    if (patch.monthlyLimit !== undefined) row.monthlyLimit = patch.monthlyLimit
    if (patch.status !== undefined) row.status = patch.status
    row.updatedAt = new Date().toISOString()
    return row
  },
}
