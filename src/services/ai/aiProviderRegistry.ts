import type { AiTaskType, StructuredQualificationOutput, AiClassification } from '@/types'
import { assertValidScore, classifyAiScore, qualificationAdminConfig } from '@/config/qualification'
import { AppError } from '@/lib/errors'
import type { QualificationAIProvider, QualifyLeadAIRaw } from './qualificationProvider'
import { MockAIQualificationProvider, OpenAIQualificationProvider } from './qualificationProvider'
import { env } from '@/config/env'

export interface AIQualificationProviderAdapter {
  id: string
  name: string
  category: 'LLM' | 'EMBEDDING' | 'CLASSIFICATION'
  enabled: boolean
  provider: QualificationAIProvider
  tasks: AiTaskType[]
  estimateCost(leadCount: number): number
  getCapabilities(): { tasks: AiTaskType[]; structuredOutput: boolean; streaming: boolean }
  qualify: QualificationAIProvider['qualifyLead']
  generateExplanation?(raw: QualifyLeadAIRaw): string
  classify?(score: number | null): AiClassification
}

const registry = new Map<string, AIQualificationProviderAdapter>()

function ensureDefaults() {
  if (registry.size > 0) return
  const mock = new MockAIQualificationProvider()
  registerInternal({
    id: 'mock_llm',
    name: 'Mock LLM Qualification',
    category: 'LLM',
    enabled: true,
    provider: mock,
    tasks: ['LEAD_QUALIFICATION', 'LEAD_CLASSIFICATION', 'LEAD_EXPLANATION'],
    estimateCost: (n) => n * qualificationAdminConfig.estimatedCreditsPerLead,
    getCapabilities: () => ({
      tasks: ['LEAD_QUALIFICATION', 'LEAD_CLASSIFICATION', 'LEAD_EXPLANATION'],
      structuredOutput: true,
      streaming: false,
    }),
    qualify: (input) => mock.qualifyLead(input),
    generateExplanation: (raw) => raw.reasoningSummary,
    classify: (score) => classifyAiScore(score),
  })
  const openai = new OpenAIQualificationProvider()
  registerInternal({
    id: 'openai_llm',
    name: 'OpenAI Qualification',
    category: 'LLM',
    enabled: env.aiProvider === 'openai',
    provider: openai,
    tasks: ['LEAD_QUALIFICATION', 'LEAD_CLASSIFICATION', 'LEAD_EXPLANATION'],
    estimateCost: (n) => n * qualificationAdminConfig.estimatedCreditsPerLead,
    getCapabilities: () => ({
      tasks: ['LEAD_QUALIFICATION', 'LEAD_CLASSIFICATION', 'LEAD_EXPLANATION'],
      structuredOutput: true,
      streaming: false,
    }),
    qualify: (input) => openai.qualifyLead(input),
    generateExplanation: (raw) => raw.reasoningSummary,
    classify: (score) => classifyAiScore(score),
  })
}

function registerInternal(entry: AIQualificationProviderAdapter) {
  registry.set(entry.id, entry)
}

/**
 * AI provider registry — credentials never stored here.
 */
export const aiProviderRegistry = {
  register(entry: AIQualificationProviderAdapter): void {
    registry.set(entry.id, entry)
  },
  get(id: string): AIQualificationProviderAdapter | null {
    ensureDefaults()
    return registry.get(id) ?? null
  },
  list(): AIQualificationProviderAdapter[] {
    ensureDefaults()
    return [...registry.values()]
  },
  enable(id: string): void {
    ensureDefaults()
    const e = registry.get(id)
    if (e) e.enabled = true
  },
  disable(id: string): void {
    ensureDefaults()
    const e = registry.get(id)
    if (e) e.enabled = false
  },
  getPrimary(): AIQualificationProviderAdapter {
    ensureDefaults()
    const preferred =
      env.aiProvider === 'openai'
        ? registry.get('openai_llm')
        : registry.get('mock_llm')
    if (preferred?.enabled) return preferred
    const any = [...registry.values()].find((e) => e.enabled)
    if (!any) {
      throw new AppError('No AI qualification provider enabled.', {
        code: 'ai_unavailable',
        status: 503,
      })
    }
    return any
  },
  getFallback(excludeId?: string): AIQualificationProviderAdapter | null {
    ensureDefaults()
    return (
      [...registry.values()].find((e) => e.enabled && e.id !== excludeId) ?? null
    )
  },
  reset(): void {
    registry.clear()
  },
}

/**
 * Validate Prompt 12 structured AI JSON. Reject invalid scores — never invent.
 */
export function validateStructuredQualificationOutput(
  raw: unknown,
): StructuredQualificationOutput {
  if (!raw || typeof raw !== 'object') {
    throw new AppError('AI output was not structured JSON.', {
      code: 'ai_invalid_response',
      status: 422,
    })
  }
  const o = raw as Record<string, unknown>
  try {
    const classification = String(o.classification ?? 'REVIEW').toUpperCase()
    if (!['HIGH', 'MEDIUM', 'LOW', 'REVIEW'].includes(classification)) {
      throw new Error('Invalid classification')
    }
    const out: StructuredQualificationOutput = {
      qualificationScore: assertValidScore(o.qualificationScore, 'qualificationScore'),
      relevanceScore: assertValidScore(o.relevanceScore, 'relevanceScore'),
      fitScore: assertValidScore(o.fitScore, 'fitScore'),
      intentScore: assertValidScore(o.intentScore, 'intentScore'),
      riskScore: assertValidScore(o.riskScore, 'riskScore'),
      confidenceScore: assertValidScore(o.confidenceScore, 'confidenceScore'),
      classification: classification as AiClassification,
      reasons: Array.isArray(o.reasons) ? o.reasons.map(String) : [],
      evidence: Array.isArray(o.evidence) ? o.evidence.map(String) : [],
      missingInformation: Array.isArray(o.missingInformation)
        ? o.missingInformation.map(String)
        : [],
    }
    // Safety: reject invented intent / genuine claims
    const blob = [...out.reasons, ...out.evidence].join(' ').toLowerCase()
    if (
      /guaranteed|definitely buy|99%\s*genuine|will convert|will purchase/.test(blob)
    ) {
      throw new AppError('AI output contained unsupported conversion claims.', {
        code: 'ai_invalid_response',
        status: 422,
      })
    }
    for (const kw of qualificationAdminConfig.forbiddenAttributeKeywords) {
      if (blob.includes(kw)) {
        throw new AppError('AI output referenced protected attributes.', {
          code: 'ai_invalid_response',
          status: 422,
        })
      }
    }
    return out
  } catch (error) {
    if (error instanceof AppError) throw error
    throw new AppError(
      error instanceof Error ? error.message : 'Invalid AI qualification scores.',
      { code: 'ai_invalid_response', status: 422 },
    )
  }
}

/** Server-side prompt template — not stored in React components */
export function buildQualificationPromptTemplate(input: {
  campaignName: string
  targetingSummary: string
  businessProfile: string
  leadSummary: string
  verificationSummary: string
  trustScore: number | null
  source: string
}): string {
  return [
    'You are LeadX AI Qualification. Score campaign fit only — never invent facts.',
    'Do not invent contact info, company size, revenue, buyer intent, or decision-makers.',
    'Do not claim guaranteed purchase intent or conversion. Do not say "99% genuine".',
    'Use UNKNOWN when information is unavailable. Distinguish evidence from inference.',
    'Never score using religion, race/ethnicity, political affiliation, sexual orientation, or health.',
    '',
    `Campaign: ${input.campaignName}`,
    `Targeting: ${input.targetingSummary}`,
    `Business: ${input.businessProfile}`,
    `Lead: ${input.leadSummary}`,
    `Verification: ${input.verificationSummary}`,
    `Trust Score (data reliability, not quality): ${input.trustScore ?? 'unknown'}`,
    `Source: ${input.source}`,
    '',
    'Return strict JSON: qualificationScore, relevanceScore, fitScore, intentScore, riskScore, confidenceScore, classification (HIGH|MEDIUM|LOW|REVIEW), reasons[], evidence[], missingInformation[].',
  ].join('\n')
}
