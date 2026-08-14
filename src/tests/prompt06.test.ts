/**
 * Prompt 06 — AI Lead Qualification + Lead Quality Scoring Engine tests.
 */

import { beforeEach, describe, expect, it } from 'vitest'
import { seedData } from '@/data/seed'
import { authService } from '@/services/auth/authService'
import { aiQualificationService } from '@/services/ai/aiQualificationService'
import { qualificationCreditService } from '@/services/ai/qualificationCreditService'
import {
  MockAIQualificationProvider,
  validateQualificationRaw,
} from '@/services/ai/qualificationProvider'
import { leadScoringService } from '@/services/scoring/leadScoringService'
import {
  classifyQualityScore,
  clampScore,
  qualificationAdminConfig,
} from '@/config/qualification'
import { setStoredToken, setUiActiveBusinessId } from '@/services/session/context'
import { AppError } from '@/lib/errors'
import type { Campaign, Lead } from '@/types'
import { emptyTargeting } from '@/types/campaign'
import { QUALIFICATION_PROMPT_VERSION } from '@/types/qualification'

function installLocalStorage() {
  const store = new Map<string, string>()
  // @ts-expect-error test shim
  globalThis.localStorage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value)
    },
    removeItem: (key: string) => {
      store.delete(key)
    },
    clear: () => store.clear(),
    key: () => null,
    length: 0,
  }
}

beforeEach(() => {
  installLocalStorage()
  setStoredToken(null)
  setUiActiveBusinessId(null)
  qualificationCreditService.reset()
  seedData.leadQualificationResults = []
  seedData.leadQualificationHistory = []
  seedData.leadReviews = []
  // Reset lead score fields on seed leads
  for (const lead of seedData.leads) {
    lead.qualityScore = null
    lead.relevanceScore = null
    lead.intentScore = null
    lead.qualificationStatus = null
    lead.qualityClassification = null
  }
})

async function loginAs(email: string, password = 'password') {
  return authService.login({ email, password })
}

function baseLead(overrides: Partial<Lead> = {}): Lead {
  const now = new Date().toISOString()
  return {
    id: 'lead_q_test',
    tenantId: 'tenant_demo',
    businessId: 'biz_cosmetics',
    campaignId: 'camp_wb_distributors',
    businessName: 'Demo Cosmetics Distributor 01',
    companyName: 'Demo Cosmetics Distributor 01',
    contactName: null,
    description: 'Cosmetics distributor serving West Bengal retailers.',
    email: 'sales@abccosmetics.example',
    phone: '+919000010001',
    website: 'https://abccosmetics.example',
    industry: 'Cosmetics',
    businessType: 'Distributor',
    city: 'Kolkata',
    state: 'West Bengal',
    country: 'India',
    address: null,
    postalCode: null,
    latitude: null,
    longitude: null,
    sourceProvider: 'MOCK_PROVIDER',
    sourceRecordId: 'mock_cos_001',
    sourceUrl: null,
    sourceRef: 'mock_cos_001',
    status: 'discovered',
    verificationStatus: 'pending',
    qualityScore: null,
    relevanceScore: null,
    intentScore: null,
    qualificationStatus: null,
    qualityClassification: null,
    deliveryStatus: 'pending',
    deliveredAt: null,
    isSaved: false,
    followUpAt: null,
    isMock: true,
    discoveryJobId: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  }
}

function baseCampaign(): Campaign {
  const now = new Date().toISOString()
  return {
    id: 'camp_wb_distributors',
    tenantId: 'tenant_demo',
    businessId: 'biz_cosmetics',
    name: 'West Bengal Distributors',
    description: '',
    naturalLanguageRequirement: 'cosmetics distributors',
    status: 'active',
    targeting: {
      ...emptyTargeting(),
      targetIndustries: ['Cosmetics', 'FMCG'],
      targetBusinessTypes: ['Distributor'],
      targetLeadTypes: ['Distributor'],
      locations: ['West Bengal', 'Kolkata', 'India'],
      countries: ['India'],
      states: ['West Bengal'],
      cities: ['Kolkata'],
      includeKeywords: ['cosmetics distributor'],
      excludeKeywords: ['jobs', 'employment', 'internship'],
      qualificationCriteria: ['Must be a distributor'],
    },
    creditsUsed: 0,
    creditsRemainingPlaceholder: null,
    priority: 'normal',
    activatedAt: now,
    pausedAt: null,
    archivedAt: null,
    currentTargetingVersionId: 'ctv_wb_1',
    createdAt: now,
    updatedAt: now,
  }
}

describe('Prompt 06 — scoring components', () => {
  it('clamps scores to 0–100 and rejects out of range via null', () => {
    expect(clampScore(92)).toBe(92)
    expect(clampScore(-1)).toBeNull()
    expect(clampScore(101)).toBeNull()
    expect(clampScore(null)).toBeNull()
  })

  it('classifies with configurable thresholds', () => {
    expect(classifyQualityScore(95)).toBe('excellent')
    expect(classifyQualityScore(80)).toBe('high')
    expect(classifyQualityScore(65)).toBe('medium')
    expect(classifyQualityScore(45)).toBe('low')
    expect(classifyQualityScore(10)).toBe('very_low')
    expect(classifyQualityScore(null)).toBe('not_scored')
  })

  it('calculates relevance for strong vs poor campaign fit', () => {
    const campaign = baseCampaign()
    const strong = leadScoringService.calculateRelevanceScore({
      lead: baseLead(),
      campaign,
    })
    expect(strong.score).toBeGreaterThanOrEqual(80)
    expect(strong.matched).toContain('Industry')
    expect(strong.matched).toContain('Location')

    const poor = leadScoringService.calculateRelevanceScore({
      lead: baseLead({
        businessName: 'Downtown Restaurant',
        industry: 'Food Service',
        businessType: 'Restaurant',
        description: 'Family restaurant',
        city: 'Singapore',
        state: null,
        country: 'Singapore',
      }),
      campaign,
    })
    expect(poor.score).toBeLessThan(40)
    expect(poor.negative.some((s) => s.toLowerCase().includes('industry'))).toBe(true)
  })

  it('returns null intent when signals are insufficient', () => {
    const intent = leadScoringService.calculateIntentComponent({
      lead: baseLead({
        description: null,
        website: null,
        businessType: null,
      }),
      relevanceScore: 20,
    })
    expect(intent).toBeNull()
  })

  it('does not heavily penalize missing website alone for completeness', () => {
    const withSite = leadScoringService.calculateDataCompletenessScore(
      baseLead({ website: 'https://example.com', email: null, phone: null }),
    )
    const withPhone = leadScoringService.calculateDataCompletenessScore(
      baseLead({ website: null, email: null, phone: '+919999999999' }),
    )
    expect(withPhone).toBeGreaterThanOrEqual(70)
    expect(Math.abs(withSite - withPhone)).toBeLessThanOrEqual(5)
  })

  it('uses configurable weights for quality breakdown', () => {
    const w = qualificationAdminConfig.weights
    expect(w.verification + w.relevance + w.intent + w.dataCompleteness + w.source).toBe(100)

    const { qualityScore, breakdown } = leadScoringService.calculateQualityScore({
      verificationComponent: 80,
      relevanceScore: 90,
      intentScore: 70,
      dataCompletenessScore: 100,
      sourceScore: 0,
    })
    expect(qualityScore).not.toBeNull()
    expect(breakdown.verification.max).toBe(w.verification)
    expect(breakdown.relevance.max).toBe(w.relevance)
    expect(breakdown.total).toBe(qualityScore)
  })

  it('returns null quality when relevance and verification are both missing', () => {
    const { qualityScore } = leadScoringService.calculateQualityScore({
      verificationComponent: null,
      relevanceScore: null,
      intentScore: null,
      dataCompletenessScore: 50,
      sourceScore: 0,
    })
    expect(qualityScore).toBeNull()
  })
})

describe('Prompt 06 — mock AI qualification', () => {
  const provider = new MockAIQualificationProvider()

  it('produces strong match for cosmetics distributor', async () => {
    const raw = await provider.qualifyLead({
      lead: baseLead(),
      campaign: baseCampaign(),
      verification: null,
    })
    expect(raw.qualificationStatus).toBe('qualified')
    expect(raw.relevanceScore).toBeGreaterThanOrEqual(80)
    expect(raw.confidence).toBeNull()
  })

  it('marks insufficient data without inventing scores', async () => {
    const raw = await provider.qualifyLead({
      lead: baseLead({
        businessName: 'Insufficient Data Co',
        industry: null,
        businessType: null,
        city: null,
        state: null,
        country: null,
        description: null,
      }),
      campaign: baseCampaign(),
      verification: null,
    })
    expect(raw.qualificationStatus).toBe('insufficient_data')
    expect(raw.relevanceScore).toBeNull()
    expect(raw.intentScore).toBeNull()
  })

  it('flags conflicting/ambiguous leads for review', async () => {
    const raw = await provider.qualifyLead({
      lead: baseLead({ businessName: 'Ambiguous Conflict Traders' }),
      campaign: baseCampaign(),
      verification: null,
    })
    expect(raw.qualificationStatus).toBe('requires_review')
    expect(raw.confidence).toBeNull()
  })

  it('unqualifies excluded keyword employment signals', async () => {
    const raw = await provider.qualifyLead({
      lead: baseLead({
        description: 'Looking for employment opportunities in cosmetics',
      }),
      campaign: baseCampaign(),
      verification: null,
    })
    expect(raw.qualificationStatus).toBe('unqualified')
    expect(raw.negativeSignals.some((s) => s.toLowerCase().includes('excluded'))).toBe(true)
  })

  it('validates AI output and rejects invalid scores', () => {
    expect(() =>
      validateQualificationRaw({
        qualificationStatus: 'qualified',
        relevanceScore: 150,
        intentScore: null,
        matchedCriteria: [],
        unmatchedCriteria: [],
        positiveSignals: [],
        negativeSignals: [],
        unknownSignals: [],
        reasoningSummary: 'ok',
        recommendation: 'ok',
        confidence: null,
      }),
    ).toThrow(AppError)

    expect(() =>
      validateQualificationRaw({
        qualificationStatus: 'not_a_status',
        relevanceScore: 50,
        intentScore: null,
        matchedCriteria: [],
        unmatchedCriteria: [],
        positiveSignals: [],
        negativeSignals: [],
        unknownSignals: [],
        reasoningSummary: 'ok',
        recommendation: 'ok',
        confidence: null,
      }),
    ).toThrow(AppError)
  })
})

describe('Prompt 06 — qualification service', () => {
  it('qualifies a seed lead and stores history with targeting + prompt version', async () => {
    await loginAs('demo@leadx.app')
    setUiActiveBusinessId('biz_real_estate')
    const lead = seedData.leads.find((l) => l.id === 'lead_mock_001')!
    const result = await aiQualificationService.qualifyLead(lead.id)
    expect(result.leadId).toBe(lead.id)
    expect(result.promptVersion).toBe(QUALIFICATION_PROMPT_VERSION)
    expect(result.provider).toBe('mock')
    expect(result.targetingVersionId).toBeTruthy()
    expect(lead.qualityClassification).not.toBeNull()

    const history = await aiQualificationService.listHistory(lead.id)
    expect(history.length).toBeGreaterThanOrEqual(1)
    expect(history[0]!.promptVersion).toBe(QUALIFICATION_PROMPT_VERSION)
  })

  it('requalify appends history without overwriting prior entries', async () => {
    await loginAs('demo@leadx.app')
    setUiActiveBusinessId('biz_real_estate')
    const leadId = 'lead_mock_001'
    await aiQualificationService.qualifyLead(leadId)
    await aiQualificationService.requalifyLead(leadId)
    const history = await aiQualificationService.listHistory(leadId)
    expect(history.length).toBeGreaterThanOrEqual(2)
  })

  it('stores human review separately from AI result', async () => {
    await loginAs('demo@leadx.app')
    setUiActiveBusinessId('biz_real_estate')
    const leadId = 'lead_mock_001'
    const ai = await aiQualificationService.qualifyLead(leadId)
    const review = await aiQualificationService.submitReview({
      leadId,
      decision: 'needs_follow_up',
      note: 'Call next week',
    })
    expect(review.decision).toBe('needs_follow_up')
    const still = await aiQualificationService.getResult(leadId)
    expect(still?.qualificationStatus).toBe(ai.qualificationStatus)
    expect(still?.qualityScore).toBe(ai.qualityScore)
  })

  it('batch qualification respects limit and isolates failures', async () => {
    await loginAs('demo@leadx.app')
    setUiActiveBusinessId('biz_real_estate')
    const { results, failures } = await aiQualificationService.qualifyBatch([
      'lead_mock_001',
      'lead_mock_002',
      'lead_does_not_exist',
    ])
    expect(results.length).toBeGreaterThanOrEqual(1)
    expect(failures.some((f) => f.leadId === 'lead_does_not_exist')).toBe(true)
  })

  it('blocks cross-tenant qualification', async () => {
    await loginAs('other@leadx.app')
    await expect(aiQualificationService.qualifyLead('lead_mock_001')).rejects.toThrow()
  })

  it('sales role cannot qualify (permission)', async () => {
    await loginAs('viewer@leadx.app')
    setUiActiveBusinessId('biz_real_estate')
    await expect(aiQualificationService.qualifyLead('lead_mock_001')).rejects.toThrow()
  })

  it('credit estimate and canQualify foundation works', async () => {
    const estimate = await qualificationCreditService.estimateCost(5)
    expect(estimate.estimatedCredits).toBe(
      5 * qualificationAdminConfig.estimatedCreditsPerLead,
    )
    await loginAs('demo@leadx.app')
    const check = await qualificationCreditService.canQualify('tenant_demo', 1)
    expect(check.allowed).toBe(true)
  })

  it('explainScore returns disclaimer and never auto-runs AI', async () => {
    await loginAs('demo@leadx.app')
    setUiActiveBusinessId('biz_real_estate')
    const explained = await aiQualificationService.explainScore('lead_mock_002')
    expect(explained.result).toBeNull()
    expect(explained.disclaimer.toLowerCase()).toContain('does not guarantee')
  })
})
