import type {
  Campaign,
  Lead,
  LeadVerificationResult,
  QualificationStatus,
} from '@/types'
import { clampScore, isValidQualificationStatus, qualificationAdminConfig } from '@/config/qualification'
import { leadScoringService } from '@/services/scoring/leadScoringService'
import { AppError } from '@/lib/errors'

export interface QualifyLeadAIInput {
  lead: Pick<
    Lead,
    | 'id'
    | 'businessName'
    | 'companyName'
    | 'industry'
    | 'businessType'
    | 'description'
    | 'website'
    | 'city'
    | 'state'
    | 'country'
    | 'sourceProvider'
    | 'email'
    | 'phone'
    | 'isMock'
  >
  campaign: Pick<
    Campaign,
    'id' | 'name' | 'naturalLanguageRequirement' | 'targeting' | 'currentTargetingVersionId'
  >
  verification: LeadVerificationResult | null
}

export interface QualifyLeadAIRaw {
  qualificationStatus: string
  relevanceScore: number | null
  intentScore: number | null
  matchedCriteria: string[]
  unmatchedCriteria: string[]
  positiveSignals: string[]
  negativeSignals: string[]
  unknownSignals: string[]
  reasoningSummary: string
  recommendation: string
  confidence: number | null
}

export interface QualificationAIProvider {
  qualifyLead(input: QualifyLeadAIInput): Promise<QualifyLeadAIRaw>
}

/**
 * Deterministic mock qualification — development only.
 * Scenarios driven by lead name / industry / completeness.
 */
export class MockAIQualificationProvider implements QualificationAIProvider {
  async qualifyLead(input: QualifyLeadAIInput): Promise<QualifyLeadAIRaw> {
    const lead = input.lead
    const name = `${lead.businessName} ${lead.description ?? ''}`.toLowerCase()
    const scoring = leadScoringService.calculateRelevanceScore({
      lead: lead as Lead,
      campaign: input.campaign as Campaign,
    })

    if (name.includes('insufficient') || (!lead.industry && !lead.businessType && !lead.city)) {
      return {
        qualificationStatus: 'insufficient_data',
        relevanceScore: null,
        intentScore: null,
        matchedCriteria: [],
        unmatchedCriteria: [],
        positiveSignals: [],
        negativeSignals: [],
        unknownSignals: ['Insufficient lead fields for campaign-fit analysis'],
        reasoningSummary:
          'Not enough structured information to evaluate campaign fit. No score was invented.',
        recommendation: 'Collect additional business/category/location data before requalifying.',
        confidence: null,
      }
    }

    if (name.includes('conflict') || name.includes('ambiguous')) {
      return {
        qualificationStatus: 'requires_review',
        relevanceScore: scoring.score,
        intentScore: null,
        matchedCriteria: scoring.matched,
        unmatchedCriteria: scoring.unmatched,
        positiveSignals: scoring.positive,
        negativeSignals: [...scoring.negative, 'Conflicting or ambiguous signals'],
        unknownSignals: ['AI uncertainty — human review recommended'],
        reasoningSummary:
          'Ambiguous campaign fit signals require human review. Evidence is incomplete or conflicting.',
        recommendation: 'Review manually before treating as qualified.',
        confidence: null,
      }
    }

    // Excluded keyword hard signal
    const hay = [lead.businessName, lead.description, lead.industry].filter(Boolean).join(' ')
    const excluded = input.campaign.targeting.excludeKeywords
    if (excluded.some((k) => hay.toLowerCase().includes(k.toLowerCase()))) {
      return {
        qualificationStatus: 'unqualified',
        relevanceScore: Math.min(scoring.score, 25),
        intentScore: null,
        matchedCriteria: scoring.matched,
        unmatchedCriteria: [...scoring.unmatched, 'Excluded Keywords'],
        positiveSignals: scoring.positive,
        negativeSignals: [...scoring.negative, 'Excluded keyword match'],
        unknownSignals: ['Contact intent unavailable'],
        reasoningSummary:
          'Lead content matches campaign exclusion signals (e.g. jobs/employment). Treated as unqualified for this campaign.',
        recommendation: 'Do not prioritize for this campaign.',
        confidence: null,
      }
    }

    const intent = leadScoringService.calculateIntentComponent({
      lead: lead as Lead,
      relevanceScore: scoring.score,
    })

    let status: QualificationStatus
    if (scoring.score >= 80 && scoring.unmatched.length === 0) status = 'qualified'
    else if (scoring.score >= 55) status = 'partially_qualified'
    else if (scoring.score < 40) status = 'unqualified'
    else status = 'partially_qualified'

    if (name.includes('restaurant') || name.includes('bootcamp')) {
      status = 'unqualified'
    }

    return {
      qualificationStatus: status,
      relevanceScore: scoring.score,
      intentScore: intent,
      matchedCriteria: scoring.matched,
      unmatchedCriteria: scoring.unmatched,
      positiveSignals: scoring.positive.length
        ? scoring.positive
        : status === 'qualified'
          ? ['Campaign category and geography align']
          : [],
      negativeSignals: scoring.negative,
      unknownSignals: [
        'Contact ownership not independently verified',
        ...(intent == null ? ['Intent signals unavailable'] : []),
      ],
      reasoningSummary:
        status === 'qualified'
          ? 'Strong campaign fit because business type, industry and target location align with campaign criteria. Public contact ownership remains unverified.'
          : status === 'partially_qualified'
            ? 'Partial campaign fit: some targeting criteria match while other signals are incomplete or weak.'
            : 'Weak campaign fit based on available industry, type, or location evidence.',
      recommendation:
        status === 'qualified'
          ? 'Prioritize for outreach after verification review.'
          : status === 'partially_qualified'
            ? 'Use cautiously — confirm missing criteria.'
            : 'Deprioritize for this campaign.',
      confidence: null,
    }
  }
}

/**
 * OpenAI qualification adapter architecture.
 * Server-side only — never exposes API keys to the browser.
 */
export class OpenAIQualificationProvider implements QualificationAIProvider {
  private readonly mock = new MockAIQualificationProvider()

  async qualifyLead(input: QualifyLeadAIInput): Promise<QualifyLeadAIRaw> {
    // Future: POST /api/ai/qualify-lead with structured JSON schema.
    // Development without server key falls back to mock.
    const hasServerKey = false
    if (!hasServerKey) {
      if (import.meta.env.VITE_APP_ENV === 'production') {
        throw new AppError('AI qualification provider is not configured.', {
          code: 'ai_unavailable',
          status: 503,
        })
      }
      return this.mock.qualifyLead(input)
    }
    throw new AppError('OpenAI qualification adapter is not connected yet.', {
      code: 'ai_unavailable',
      status: 503,
    })
  }
}

export function validateQualificationRaw(raw: QualifyLeadAIRaw): QualifyLeadAIRaw {
  if (!isValidQualificationStatus(raw.qualificationStatus)) {
    throw new AppError('Invalid AI qualification status', {
      code: 'ai_invalid_response',
      status: 502,
    })
  }
  const relevance = clampScore(raw.relevanceScore)
  const intent = clampScore(raw.intentScore)
  if (raw.relevanceScore != null && relevance == null) {
    throw new AppError('Invalid relevance score from AI', {
      code: 'ai_invalid_response',
      status: 502,
    })
  }
  if (raw.intentScore != null && intent == null) {
    throw new AppError('Invalid intent score from AI', {
      code: 'ai_invalid_response',
      status: 502,
    })
  }
  if (!Array.isArray(raw.matchedCriteria) || !Array.isArray(raw.unmatchedCriteria)) {
    throw new AppError('Malformed AI qualification arrays', {
      code: 'ai_invalid_response',
      status: 502,
    })
  }
  if (!raw.reasoningSummary?.trim()) {
    throw new AppError('Missing AI reasoning summary', {
      code: 'ai_invalid_response',
      status: 502,
    })
  }
  return {
    ...raw,
    qualificationStatus: raw.qualificationStatus,
    relevanceScore: relevance,
    intentScore: intent,
    confidence: clampScore(raw.confidence),
    matchedCriteria: raw.matchedCriteria.map(String),
    unmatchedCriteria: raw.unmatchedCriteria.map(String),
    positiveSignals: (raw.positiveSignals ?? []).map(String),
    negativeSignals: (raw.negativeSignals ?? []).map(String),
    unknownSignals: (raw.unknownSignals ?? []).map(String),
    reasoningSummary: raw.reasoningSummary.trim(),
    recommendation: (raw.recommendation ?? '').trim(),
  }
}

export const QUALIFICATION_JSON_SCHEMA = {
  name: 'leadx_lead_qualification',
  schema: {
    type: 'object',
    additionalProperties: false,
    required: [
      'qualificationStatus',
      'relevanceScore',
      'intentScore',
      'matchedCriteria',
      'unmatchedCriteria',
      'positiveSignals',
      'negativeSignals',
      'unknownSignals',
      'reasoningSummary',
      'recommendation',
      'confidence',
    ],
    properties: {
      qualificationStatus: {
        type: 'string',
        enum: [
          'qualified',
          'partially_qualified',
          'unqualified',
          'insufficient_data',
          'requires_review',
        ],
      },
      relevanceScore: { type: ['number', 'null'] },
      intentScore: { type: ['number', 'null'] },
      matchedCriteria: { type: 'array', items: { type: 'string' } },
      unmatchedCriteria: { type: 'array', items: { type: 'string' } },
      positiveSignals: { type: 'array', items: { type: 'string' } },
      negativeSignals: { type: 'array', items: { type: 'string' } },
      unknownSignals: { type: 'array', items: { type: 'string' } },
      reasoningSummary: { type: 'string' },
      recommendation: { type: 'string' },
      confidence: { type: ['number', 'null'] },
    },
  },
} as const

export function buildQualificationSystemPrompt(): string {
  return [
    'You are LeadX AI Lead Qualification.',
    'Use ONLY the provided evidence. Do not invent facts.',
    'Distinguish unknown from negative.',
    'Evaluate campaign fit (qualification), not conversion probability.',
    'Return structured JSON only. No hidden chain-of-thought.',
    'Do not guarantee customer interest or purchase.',
    `Prompt version: ${qualificationAdminConfig.promptVersion}`,
  ].join(' ')
}
