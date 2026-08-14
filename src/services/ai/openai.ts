import type { AIProvider, AnalyzeRequirementInput, RefineCampaignInput } from './types'
import type { CampaignAnalysis } from '@/types'
import { AppError } from '@/lib/errors'
import { env } from '@/config/env'
import { MockAIProvider } from './mock'

/**
 * OpenAI adapter architecture.
 * API keys must never be exposed to the browser.
 * In this frontend foundation, OpenAI calls are not executed client-side.
 * When VITE_AI_PROVIDER=openai without a server proxy / key:
 * - development → falls back to MockAIProvider
 * - production → fails safely (no fake AI output)
 */
export class OpenAIProvider implements AIProvider {
  private readonly mockFallback = new MockAIProvider()

  async analyzeCampaignRequirement(
    input: AnalyzeRequirementInput,
  ): Promise<CampaignAnalysis> {
    return this.withProviderGuard(() => this.mockFallback.analyzeCampaignRequirement(input))
  }

  async refineCampaign(input: RefineCampaignInput): Promise<CampaignAnalysis> {
    return this.withProviderGuard(() => this.mockFallback.refineCampaign(input))
  }

  private async withProviderGuard<T>(fallback: () => Promise<T>): Promise<T> {
    // Server-side OpenAI integration will use AI_API_KEY (never VITE_*).
    // This client adapter documents the contract and safe failure behavior.
    const hasServerKeyHint = false

    if (!hasServerKeyHint) {
      if (env.isDevelopment) {
        return fallback()
      }
      throw new AppError(
        'AI provider is not configured. Campaign analysis is unavailable.',
        { code: 'ai_unavailable', status: 503 },
      )
    }

    // Future: POST to /api/ai/analyze-campaign with structured JSON schema.
    throw new AppError('OpenAI server adapter is not connected yet.', {
      code: 'ai_unavailable',
      status: 503,
    })
  }
}

/**
 * Example structured prompt contract for the future server adapter.
 * Kept here for documentation — not executed in the browser.
 */
export const OPENAI_CAMPAIGN_ANALYSIS_SCHEMA = {
  name: 'leadx_campaign_analysis',
  schema: {
    type: 'object',
    additionalProperties: false,
    required: [
      'campaignSummary',
      'suggestedCampaignName',
      'targetIndustry',
      'targetBusinessTypes',
      'targetLeadTypes',
      'products',
      'services',
      'countries',
      'states',
      'cities',
      'locations',
      'includeKeywords',
      'excludeKeywords',
      'idealCustomerProfile',
      'qualificationCriteria',
      'exclusionCriteria',
      'confidence',
    ],
    properties: {
      campaignSummary: { type: 'string' },
      suggestedCampaignName: { type: 'string' },
      targetIndustry: { type: 'array', items: { type: 'string' } },
      targetBusinessTypes: { type: 'array', items: { type: 'string' } },
      targetLeadTypes: { type: 'array', items: { type: 'string' } },
      products: { type: 'array', items: { type: 'string' } },
      services: { type: 'array', items: { type: 'string' } },
      countries: { type: 'array', items: { type: 'string' } },
      states: { type: 'array', items: { type: 'string' } },
      cities: { type: 'array', items: { type: 'string' } },
      locations: { type: 'array', items: { type: 'string' } },
      includeKeywords: { type: 'array', items: { type: 'string' } },
      excludeKeywords: { type: 'array', items: { type: 'string' } },
      idealCustomerProfile: { type: 'string' },
      qualificationCriteria: { type: 'array', items: { type: 'string' } },
      exclusionCriteria: { type: 'array', items: { type: 'string' } },
      confidence: { type: ['number', 'null'] },
    },
  },
} as const
