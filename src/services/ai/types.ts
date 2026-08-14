import type { Campaign, CampaignTargeting } from '@/types'

export interface CampaignRequirementAnalysis {
  summary: string
  suggestedIndustries: string[]
  suggestedLocations: string[]
  suggestedLeadTypes: string[]
  confidence: number
}

export interface IdealCustomerProfileResult {
  profile: string
  traits: string[]
}

export interface QualificationCriteriaResult {
  criteria: string[]
}

export interface LeadClassificationResult {
  relevant: boolean
  confidence: number
  rationale: string
}

export interface LeadScoringResult {
  verificationScore: number | null
  relevanceScore: number
  intentScore: number | null
  overallQualityScore: number
  reasons: Array<{
    signal: string
    impact: number
    polarity: 'positive' | 'negative' | 'neutral'
    explanation: string
  }>
}

export interface CampaignRefinementSuggestion {
  suggestions: string[]
  updatedKeywords: string[]
}

export interface AIProvider {
  analyzeCampaignRequirement(requirement: string): Promise<CampaignRequirementAnalysis>
  generateTargeting(requirement: string): Promise<Partial<CampaignTargeting>>
  generateICP(input: {
    requirement: string
    businessContext?: string
  }): Promise<IdealCustomerProfileResult>
  generateQualificationCriteria(input: {
    requirement: string
    targeting?: Partial<CampaignTargeting>
  }): Promise<QualificationCriteriaResult>
  classifyLead(input: {
    campaign: Pick<Campaign, 'name' | 'naturalLanguageRequirement' | 'keywords' | 'locations'>
    leadSummary: string
  }): Promise<LeadClassificationResult>
  scoreLead(input: {
    campaign: Pick<Campaign, 'name' | 'naturalLanguageRequirement' | 'keywords' | 'locations'>
    leadSummary: string
  }): Promise<LeadScoringResult>
  refineCampaign(input: {
    campaign: Pick<Campaign, 'name' | 'naturalLanguageRequirement' | 'keywords'>
    feedback: string
  }): Promise<CampaignRefinementSuggestion>
}
