import { env } from '@/config/env'
import { AppError } from '@/lib/errors'
import type { LeadDataProvider } from '@/services/leads/types'
import { createLeadDataProvider } from '@/services/leads/providerFactory'

export interface ProviderCapabilityMeta {
  name: string
  capability: string[]
  rateLimitPerMinute: number
  estimatedCostPerRequest: number
  reliability: 'high' | 'medium' | 'low' | 'dev'
  configured: boolean
}

/**
 * Provider failover foundation.
 * Only configured providers may be used — never invent unknown switches.
 */
export const providerFallbackService = {
  listConfiguredProviders(): ProviderCapabilityMeta[] {
    const list: ProviderCapabilityMeta[] = [
      {
        name: 'MOCK_PROVIDER',
        capability: ['search', 'discover', 'normalize'],
        rateLimitPerMinute: 30,
        estimatedCostPerRequest: 0,
        reliability: 'dev',
        configured: true,
      },
    ]
    if (env.leadProvider === 'real-provider') {
      list.unshift({
        name: 'EXTERNAL_PROVIDER',
        capability: ['search', 'discover'],
        rateLimitPerMinute: 20,
        estimatedCostPerRequest: 1,
        reliability: 'medium',
        configured: Boolean(false), // server key required — not exposed to frontend
      })
    }
    return list
  },

  resolvePrimary(): LeadDataProvider {
    return createLeadDataProvider()
  },

  /**
   * Attempt primary; on configured failure codes, try secondary if configured.
   * Does NOT switch to unknown providers.
   */
  async withFailover<T>(
    fn: (provider: LeadDataProvider, name: string) => Promise<T>,
  ): Promise<{ result: T; provider: string }> {
    const providers = this.listConfiguredProviders().filter((p) => p.configured)
    if (!providers.length) {
      throw new AppError('No lead data provider is configured.', {
        code: 'provider_unavailable',
        status: 503,
      })
    }

    let lastError: unknown
    for (const meta of providers) {
      try {
        const provider =
          meta.name === 'MOCK_PROVIDER' || env.leadProvider === 'mock'
            ? createLeadDataProvider()
            : createLeadDataProvider()
        const result = await fn(provider, meta.name)
        return { result, provider: meta.name }
      } catch (error) {
        lastError = error
        // Only continue for transient-style failures
        const code =
          error instanceof AppError
            ? error.code
            : error instanceof Error
              ? error.message
              : ''
        if (
          !['provider_timeout', 'provider_unavailable', 'rate_limited', 'network_error'].some(
            (c) => String(code).includes(c),
          )
        ) {
          throw error
        }
      }
    }
    throw lastError instanceof Error
      ? lastError
      : new AppError('All configured providers failed.', {
          code: 'provider_unavailable',
          status: 503,
        })
  },
}
