import { env } from '@/config/env'

/**
 * Lead provider configuration.
 * Private API keys must never ship to the browser — only provider selection is client-visible.
 */
export interface LeadProviderConfig {
  provider: 'mock' | 'external' | 'real-provider'
  environment: 'development' | 'staging' | 'production'
  enabled: boolean
  maxResults: number
  previewLimit: number
  standardDiscoveryLimit: number
  maxProviderRecords: number
  timeoutMs: number
  /** Credits required to start a discovery job (foundation — deduction deferred) */
  estimatedCreditsPerJob: number
}

export const leadProviderConfig: LeadProviderConfig = {
  provider: env.leadProvider === 'real-provider' ? 'external' : 'mock',
  environment: env.appEnv,
  enabled: true,
  maxResults: 100,
  previewLimit: 20,
  standardDiscoveryLimit: 100,
  maxProviderRecords: 500,
  timeoutMs: 30_000,
  estimatedCreditsPerJob: 5,
}

export function clampDiscoveryLimit(requested: number | undefined, preview: boolean): number {
  const base = preview
    ? leadProviderConfig.previewLimit
    : leadProviderConfig.standardDiscoveryLimit
  const capped = Math.min(
    Math.max(1, requested ?? base),
    leadProviderConfig.maxProviderRecords,
    base,
  )
  return capped
}
