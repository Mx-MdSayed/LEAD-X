import type { BusinessProfile, Campaign, CampaignAnalysis, CampaignTargeting } from '@/types'

export interface AnalyzeRequirementInput {
  businessProfile: Pick<
    BusinessProfile,
    'name' | 'industry' | 'businessType' | 'description' | 'products' | 'services' | 'targetMarket' | 'city' | 'state' | 'country'
  >
  naturalLanguageRequirement: string
}

export interface RefineCampaignInput {
  businessProfile: AnalyzeRequirementInput['businessProfile']
  naturalLanguageRequirement: string
  currentAnalysis: CampaignAnalysis
  feedback?: string
}

/** Legacy helpers retained for scoring/classification stubs */
export interface CampaignRequirementAnalysis {
  summary: string
  suggestedIndustries: string[]
  suggestedLocations: string[]
  suggestedLeadTypes: string[]
  confidence: number | null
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
  confidence: number | null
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

export interface AIProvider {
  analyzeCampaignRequirement(input: AnalyzeRequirementInput): Promise<CampaignAnalysis>
  refineCampaign(input: RefineCampaignInput): Promise<CampaignAnalysis>
  generateTargeting?(requirement: string): Promise<Partial<CampaignTargeting>>
  generateICP?(input: {
    requirement: string
    businessContext?: string
  }): Promise<IdealCustomerProfileResult>
  generateQualificationCriteria?(input: {
    requirement: string
    targeting?: Partial<CampaignTargeting>
  }): Promise<QualificationCriteriaResult>
  classifyLead?(input: {
    campaign: Pick<Campaign, 'name' | 'naturalLanguageRequirement'>
    leadSummary: string
  }): Promise<LeadClassificationResult>
  scoreLead?(input: {
    campaign: Pick<Campaign, 'name' | 'naturalLanguageRequirement'>
    leadSummary: string
  }): Promise<LeadScoringResult>
}
