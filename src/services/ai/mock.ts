import type {
  AIProvider,
  CampaignRefinementSuggestion,
  CampaignRequirementAnalysis,
  IdealCustomerProfileResult,
  LeadClassificationResult,
  LeadScoringResult,
  QualificationCriteriaResult,
} from './types'
import type { CampaignTargeting } from '@/types'

function delay(ms = 250): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/**
 * Mock AI provider for local development.
 * Does not call external APIs and must not fabricate production leads.
 */
export class MockAIProvider implements AIProvider {
  async analyzeCampaignRequirement(requirement: string): Promise<CampaignRequirementAnalysis> {
    await delay()
    return {
      summary: `Understood requirement: ${requirement.slice(0, 160)}`,
      suggestedIndustries: extractTokens(requirement, ['real estate', 'cosmetics', 'it', 'fmcg']),
      suggestedLocations: extractTokens(requirement, ['kolkata', 'west bengal', 'mumbai', 'delhi']),
      suggestedLeadTypes: extractTokens(requirement, [
        'buyer',
        'distributor',
        'dealer',
        'retailer',
        'investor',
      ]),
      confidence: 0.72,
    }
  }

  async generateTargeting(requirement: string): Promise<Partial<CampaignTargeting>> {
    await delay()
    const analysis = await this.analyzeCampaignRequirement(requirement)
    return {
      targetIndustry: analysis.suggestedIndustries[0] ?? null,
      targetLeadType: analysis.suggestedLeadTypes[0] ?? null,
      locations: analysis.suggestedLocations.map(titleCase),
      keywords: requirement
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((w) => w.length > 3)
        .slice(0, 8),
      excludedKeywords: [],
      qualificationCriteria: ['Matches target location', 'Relevant business activity'],
      discoveryCriteria: ['Public business listing signals'],
      dailyLeadPreference: null,
    }
  }

  async generateICP(input: {
    requirement: string
    businessContext?: string
  }): Promise<IdealCustomerProfileResult> {
    await delay()
    return {
      profile: `Ideal prospect for: ${input.requirement.slice(0, 120)}`,
      traits: [
        'Operates in target geography',
        'Matches requested business role',
        'Shows reachable business presence',
      ],
    }
  }

  async generateQualificationCriteria(): Promise<QualificationCriteriaResult> {
    await delay()
    return {
      criteria: [
        'Location relevance',
        'Industry or business-type relevance',
        'Sufficient contact or web presence for follow-up',
      ],
    }
  }

  async classifyLead(): Promise<LeadClassificationResult> {
    await delay()
    return {
      relevant: true,
      confidence: 0.68,
      rationale: 'Mock classification — replace with real AI provider in production.',
    }
  }

  async scoreLead(): Promise<LeadScoringResult> {
    await delay()
    return {
      verificationScore: null,
      relevanceScore: 75,
      intentScore: null,
      overallQualityScore: 70,
      reasons: [
        {
          signal: 'mock_relevance',
          impact: 15,
          polarity: 'positive',
          explanation: 'Mock relevance signal for development only',
        },
      ],
    }
  }

  async refineCampaign(input: {
    campaign: { name: string; naturalLanguageRequirement: string; keywords: string[] }
    feedback: string
  }): Promise<CampaignRefinementSuggestion> {
    await delay()
    return {
      suggestions: [
        `Consider refining keywords based on: ${input.feedback.slice(0, 80)}`,
        'Review excluded keywords to reduce noise',
      ],
      updatedKeywords: [...input.campaign.keywords, 'qualified prospect'],
    }
  }
}

function extractTokens(text: string, candidates: string[]): string[] {
  const lower = text.toLowerCase()
  return candidates.filter((c) => lower.includes(c))
}

function titleCase(value: string): string {
  return value.replace(/\b\w/g, (c) => c.toUpperCase())
}
