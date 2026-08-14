import type { Campaign, Lead, LeadVerificationResult, ScoreBreakdown } from '@/types'
import {
  classifyQualityScore,
  clampScore,
  qualificationAdminConfig,
} from '@/config/qualification'

function includesAny(hay: string, needles: string[]): boolean {
  const h = hay.toLowerCase()
  return needles.some((n) => n && h.includes(n.toLowerCase()))
}

/**
 * Deterministic, explainable scoring components.
 * Does not invent scores when inputs are insufficient.
 */
export const leadScoringService = {
  calculateDataCompletenessScore(lead: Lead): number {
    const fields: Array<unknown> = [
      lead.businessName || lead.companyName,
      lead.industry,
      lead.businessType,
      lead.website,
      lead.email,
      lead.phone,
      lead.address,
      lead.city,
      lead.state,
      lead.country,
      lead.description,
    ]
    // Website absence is not heavily penalized — count contact OR website as one "reachability" signal
    const hasName = Boolean(lead.businessName || lead.companyName)
    const hasCategory = Boolean(lead.industry || lead.businessType)
    const hasLocation = Boolean(lead.city || lead.state || lead.country)
    const hasReach = Boolean(lead.website || lead.email || lead.phone)
    const hasDescription = Boolean(lead.description)
    const hasAddress = Boolean(lead.address)

    let score = 0
    if (hasName) score += 25
    if (hasCategory) score += 20
    if (hasLocation) score += 20
    if (hasReach) score += 20
    if (hasDescription) score += 10
    if (hasAddress) score += 5
    // Cap — do not require website specifically
    void fields
    return Math.min(100, score)
  },

  calculateSourceScore(lead: Lead): number {
    const key = lead.sourceProvider
    const map = qualificationAdminConfig.sourceQuality
    if (key in map) return map[key]!
    const lower = key.toLowerCase()
    if (lower.includes('mock')) return 0
    return map.general_search ?? 50
  },

  calculateVerificationComponent(verification: LeadVerificationResult | null): number | null {
    if (!verification) return null
    if (verification.confidenceScore != null) return clampScore(verification.confidenceScore)
    if (verification.status === 'verified') return 80
    if (verification.status === 'partially_verified') return 55
    if (verification.status === 'failed') return 15
    if (verification.status === 'unavailable' || verification.status === 'unverifiable')
      return null
    return null
  },

  calculateRelevanceScore(input: {
    lead: Lead
    campaign: Campaign
  }): { score: number; matched: string[]; unmatched: string[]; positive: string[]; negative: string[] } {
    const { lead, campaign } = input
    const t = campaign.targeting
    const matched: string[] = []
    const unmatched: string[] = []
    const positive: string[] = []
    const negative: string[] = []

    let points = 0
    let possible = 0

    // Industry (weight 30)
    possible += 30
    const industries = t.targetIndustries.map((i) => i.toLowerCase())
    const leadIndustry = (lead.industry ?? '').toLowerCase()
    if (!leadIndustry || !industries.length) {
      // unknown — no points, no fail
    } else if (industries.some((i) => leadIndustry.includes(i) || i.includes(leadIndustry))) {
      points += 30
      matched.push('Industry')
      positive.push('Relevant industry')
    } else {
      unmatched.push('Industry')
      negative.push('Industry mismatch')
    }

    // Business / lead type (weight 25)
    possible += 25
    const types = [...t.targetBusinessTypes, ...t.targetLeadTypes].map((x) => x.toLowerCase())
    const leadType = (lead.businessType ?? '').toLowerCase()
    if (!leadType || !types.length) {
      // unknown
    } else if (types.some((x) => leadType.includes(x) || x.includes(leadType))) {
      points += 25
      matched.push('Business Type')
      positive.push('Relevant business type')
    } else {
      unmatched.push('Business Type')
      negative.push('Business type mismatch')
    }

    // Location (weight 30)
    possible += 30
    const leadLoc = [lead.city, lead.state, lead.country].filter(Boolean).join(' ').toLowerCase()
    const targets = t.locations.map((l) => l.toLowerCase())
    if (!leadLoc || !targets.length) {
      // unknown
    } else if (targets.some((loc) => leadLoc.includes(loc) || loc.includes(leadLoc.split(',')[0] ?? ''))) {
      points += 30
      matched.push('Location')
      positive.push('Target location match')
    } else {
      unmatched.push('Location')
      negative.push('Location mismatch')
    }

    // Excluded keywords (weight 15 as penalty)
    possible += 15
    const hay = [lead.businessName, lead.description, lead.industry, lead.businessType]
      .filter(Boolean)
      .join(' ')
      .toLowerCase()
    const excluded = t.excludeKeywords
    if (excluded.length && includesAny(hay, excluded)) {
      unmatched.push('Excluded Keywords')
      negative.push('Excluded keyword signal')
      // earn 0 of 15
    } else {
      points += 15
      if (excluded.length) matched.push('Exclusion Criteria')
    }

    // Keywords soft boost (not required)
    if (t.includeKeywords.length && includesAny(hay, t.includeKeywords)) {
      positive.push('Keyword overlap with campaign includes')
      points = Math.min(possible, points + 5)
      possible += 5
    }

    const score = possible > 0 ? Math.round((points / possible) * 100) : 0
    return { score: clampScore(score) ?? 0, matched, unmatched, positive, negative }
  },

  calculateIntentComponent(input: {
    lead: Lead
    relevanceScore: number
  }): number | null {
    // Intent is only scored when there are reliable activity/category signals.
    // Mock/dev: use available business presence signals; do not invent buyer intent.
    const signals: string[] = []
    if (input.lead.description) signals.push('description')
    if (input.lead.website) signals.push('website_presence')
    if (input.lead.businessType) signals.push('business_type')
    if (input.relevanceScore >= 70) signals.push('strong_category_fit')

    if (signals.length < 2) return null

    let score = 40
    if (signals.includes('description')) score += 15
    if (signals.includes('website_presence')) score += 15
    if (signals.includes('business_type')) score += 15
    if (signals.includes('strong_category_fit')) score += 15
    return clampScore(Math.min(100, score))
  },

  calculateQualityScore(input: {
    verificationComponent: number | null
    relevanceScore: number | null
    intentScore: number | null
    dataCompletenessScore: number
    sourceScore: number
  }): { qualityScore: number | null; breakdown: ScoreBreakdown } {
    const w = qualificationAdminConfig.weights
    const breakdown: ScoreBreakdown = {
      verification: { earned: 0, max: w.verification },
      relevance: { earned: 0, max: w.relevance },
      intent: { earned: 0, max: w.intent },
      dataCompleteness: {
        earned: Math.round((input.dataCompletenessScore / 100) * w.dataCompleteness),
        max: w.dataCompleteness,
      },
      source: {
        earned: Math.round((input.sourceScore / 100) * w.source),
        max: w.source,
      },
      total: null,
    }

    // If relevance is null and verification null — insufficient
    if (input.relevanceScore == null && input.verificationComponent == null) {
      return { qualityScore: null, breakdown }
    }

    let earned = breakdown.dataCompleteness.earned + breakdown.source.earned
    let max = breakdown.dataCompleteness.max + breakdown.source.max

    if (input.verificationComponent != null) {
      breakdown.verification.earned = Math.round(
        (input.verificationComponent / 100) * w.verification,
      )
      earned += breakdown.verification.earned
      max += breakdown.verification.max
    } else {
      // redistribute verification weight out — do not invent
      max += 0
    }

    if (input.relevanceScore != null) {
      breakdown.relevance.earned = Math.round((input.relevanceScore / 100) * w.relevance)
      earned += breakdown.relevance.earned
      max += breakdown.relevance.max
    }

    if (input.intentScore != null) {
      breakdown.intent.earned = Math.round((input.intentScore / 100) * w.intent)
      earned += breakdown.intent.earned
      max += breakdown.intent.max
    }

    if (max <= 0) return { qualityScore: null, breakdown }
    const total = clampScore((earned / max) * 100)
    breakdown.total = total
    return { qualityScore: total, breakdown }
  },

  classify(score: number | null) {
    return classifyQualityScore(score)
  },
}
