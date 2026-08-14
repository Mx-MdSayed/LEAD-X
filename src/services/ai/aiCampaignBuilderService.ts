import type { AnalyzeRequirementInput, RefineCampaignInput } from '@/services/ai/types'
import type { CampaignAnalysis } from '@/types'
import { services } from '@/services'
import { AppError } from '@/lib/errors'

const MIN_REQUIREMENT_LENGTH = 12
const VAGUE_PATTERNS = [
  /^i need leads\.?$/i,
  /^need leads\.?$/i,
  /^leads\.?$/i,
  /^find leads\.?$/i,
]

export function validateRequirementText(requirement: string): {
  ok: boolean
  message?: string
  suggestions?: string[]
} {
  const trimmed = requirement.trim()
  if (!trimmed) {
    return {
      ok: false,
      message: 'Please describe the leads you are looking for.',
      suggestions: [
        'What do you sell?',
        'Who do you want to reach?',
        'Which location?',
        'What type of customer/business?',
        'Any specific industry?',
      ],
    }
  }
  if (trimmed.length < MIN_REQUIREMENT_LENGTH || VAGUE_PATTERNS.some((re) => re.test(trimmed))) {
    return {
      ok: false,
      message: 'Please provide a little more information.',
      suggestions: [
        'What do you sell?',
        'Who do you want to reach?',
        'Which location?',
        'What type of customer/business?',
        'Any specific industry?',
      ],
    }
  }
  return { ok: true }
}

/**
 * AI Campaign Builder service — UI talks to this, not providers directly.
 * Only called on explicit Analyze / Regenerate actions.
 */
export const aiCampaignBuilderService = {
  async analyzeRequirement(input: AnalyzeRequirementInput): Promise<CampaignAnalysis> {
    const validation = validateRequirementText(input.naturalLanguageRequirement)
    if (!validation.ok) {
      throw new AppError(validation.message ?? 'Invalid requirement', {
        code: 'validation_failed',
        status: 400,
        details: { suggestions: validation.suggestions },
      })
    }
    return services.ai.analyzeCampaignRequirement(input)
  },

  async refineCampaign(input: RefineCampaignInput): Promise<CampaignAnalysis> {
    return services.ai.refineCampaign(input)
  },
}
