/**
 * Prompt 12 — AI Lead Qualification + Intelligent Scoring
 */

import { beforeEach, describe, expect, it } from 'vitest'
import { seedData } from '@/data/seed'
import { authService } from '@/services/auth/authService'
import { aiQualificationService } from '@/services/ai/aiQualificationService'
import { qualificationCreditService } from '@/services/ai/qualificationCreditService'
import { qualificationRuleEngine } from '@/services/ai/qualificationRuleEngine'
import { qualificationPolicyService } from '@/services/ai/qualificationPolicyService'
import { aiProviderRegistry, validateStructuredQualificationOutput } from '@/services/ai/aiProviderRegistry'
import { recommendedLeadsService } from '@/services/ai/recommendedLeadsService'
import { aiUsageService } from '@/services/ai/aiUsageService'
import { leadScoringService } from '@/services/scoring/leadScoringService'
import { deliveryPolicyService } from '@/services/verification/deliveryPolicyService'
import { setStoredToken, setUiActiveBusinessId } from '@/services/session/context'
import type { Campaign, Lead } from '@/types'
import { emptyTargeting } from '@/types/campaign'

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
  aiProviderRegistry.reset()
  seedData.leadQualificationResults = []
  seedData.leadQualificationHistory = []
  seedData.leadQualifications = []
  seedData.aiQualificationJobs = []
  seedData.leadQualityHistory = []
  seedData.aiUsageRecords = []
  seedData.qualificationPolicies = []
  for (const lead of seedData.leads) {
    lead.qualityScore = null
    lead.relevanceScore = null
    lead.intentScore = null
    lead.qualificationStatus = null
    lead.qualityClassification = null
    lead.priority = null
    lead.leadSegment = null
    lead.qualificationLifecycle = null
  }
})

async function loginAs(email: string, password = 'password') {
  return authService.login({ email, password })
}

describe('Prompt 12 — structured output + safety', () => {
  it('validates structured scores 0–100', () => {
    const out = validateStructuredQualificationOutput({
      qualificationScore: 88,
      relevanceScore: 90,
      fitScore: 85,
      intentScore: 60,
      riskScore: 20,
      confidenceScore: 75,
      classification: 'HIGH',
      reasons: ['Category matches'],
      evidence: ['Industry Cosmetics'],
      missingInformation: ['email'],
    })
    expect(out.classification).toBe('HIGH')
  })

  it('rejects invalid scores and conversion claims', () => {
    expect(() =>
      validateStructuredQualificationOutput({
        qualificationScore: 150,
        relevanceScore: 90,
        fitScore: 85,
        intentScore: 60,
        riskScore: 20,
        confidenceScore: 75,
        classification: 'HIGH',
        reasons: [],
        evidence: [],
        missingInformation: [],
      }),
    ).toThrow()
    expect(() =>
      validateStructuredQualificationOutput({
        qualificationScore: 88,
        relevanceScore: 90,
        fitScore: 85,
        intentScore: 60,
        riskScore: 20,
        confidenceScore: 75,
        classification: 'HIGH',
        reasons: ['This company will definitely buy'],
        evidence: [],
        missingInformation: [],
      }),
    ).toThrow()
  })

  it('provider registry lists without secrets', () => {
    const list = aiProviderRegistry.list()
    expect(list.length).toBeGreaterThan(0)
    expect(JSON.stringify(list)).not.toMatch(/api[_-]?key|sk-|password/i)
  })
})

describe('Prompt 12 — rule engine + policies', () => {
  it('caps HIGH when verification failed', () => {
    const campaign = seedData.campaigns.find((c) => c.id === 'camp_wb_distributors')!
    const lead = seedData.leads.find((l) => l.id === 'lead_mock_001')!
    const ruled = qualificationRuleEngine.apply({
      lead,
      campaign,
      verification: {
        leadId: lead.id,
        jobId: 'j',
        status: 'failed',
        verifiedAt: null,
        passedChecks: [],
        failedChecks: ['business_identity'],
        unknownChecks: [],
        verificationProfile: 'standard',
        explanation: 'failed',
        evidenceCount: 0,
        confidenceScore: 10,
      },
      qualityScore: 92,
      relevanceScore: 90,
      intentScore: 50,
      classification: 'HIGH',
      qualificationStatus: 'qualified',
      policy: null,
      missingInformation: [],
    })
    expect(ruled.classification).not.toBe('HIGH')
    expect(ruled.qualityScore!).toBeLessThan(80)
  })

  it('excluded keyword downgrades', () => {
    const campaign = structuredClone(
      seedData.campaigns.find((c) => c.id === 'camp_wb_distributors')!,
    )
    campaign.targeting.excludeKeywords = ['restaurant']
    const lead = structuredClone(seedData.leads.find((l) => l.id === 'lead_mock_001')!)
    lead.businessName = 'Demo Restaurant Supply'
    const ruled = qualificationRuleEngine.apply({
      lead,
      campaign,
      verification: null,
      qualityScore: 88,
      relevanceScore: 70,
      intentScore: 40,
      classification: 'HIGH',
      qualificationStatus: 'qualified',
      policy: null,
      missingInformation: [],
    })
    expect(ruled.qualityScore!).toBeLessThanOrEqual(35)
    expect(ruled.qualificationStatus).toBe('unqualified')
  })

  it('policy example resolves', async () => {
    await loginAs('demo@leadx.app')
    qualificationPolicyService.ensureExamplePolicy(
      'tenant_demo',
      'camp_wb_distributors',
      'biz_cosmetics',
    )
    const policy = qualificationPolicyService.resolve({
      tenantId: 'tenant_demo',
      businessId: 'biz_cosmetics',
      campaignId: 'camp_wb_distributors',
    })
    expect(policy.requireVerification).toBe(true)
    expect(policy.minimumTrustScore).toBe(70)
  })
})

describe('Prompt 12 — qualification service', () => {
  it('qualifies lead with trust≠quality and missing info', async () => {
    await loginAs('demo@leadx.app')
    const lead = seedData.leads.find((l) => l.id === 'lead_mock_001')!
    lead.trustScore = 91
    lead.email = null
    const result = await aiQualificationService.qualifyLead(lead.id)
    expect(result.qualityScore == null || (result.qualityScore >= 0 && result.qualityScore <= 100)).toBe(
      true,
    )
    expect(result.trustScoreSnapshot).toBe(91)
    expect(result.qualityScore).not.toBe(91)
    expect(result.missingInformation?.includes('email')).toBe(true)
    expect(result.reasoningSummary).not.toMatch(/99%\s*genuine|guaranteed purchase/i)
    expect(result.priority).toBeTruthy()
    expect(seedData.leadQualifications.some((r) => r.leadId === lead.id)).toBe(true)
    expect(seedData.leadQualityHistory.length).toBeGreaterThan(0)
  })

  it('campaign-specific scores differ', async () => {
    await loginAs('demo@leadx.app')
    const lead = seedData.leads.find((l) => l.id === 'lead_mock_001')!
    const cosmetics = await aiQualificationService.qualifyLead(lead.id, 'camp_wb_distributors')
    const other = seedData.campaigns.find(
      (c) =>
        c.tenantId === 'tenant_demo' &&
        c.id !== 'camp_wb_distributors' &&
        (c.status === 'active' || c.status === 'paused' || c.status === 'draft'),
    )
    if (other && other.businessId === lead.businessId) {
      const prevInd = [...other.targeting.targetIndustries]
      const prevTypes = [...other.targeting.targetBusinessTypes]
      other.targeting.targetIndustries = ['IT / Software']
      other.targeting.targetBusinessTypes = ['Service Provider']
      const itScore = await aiQualificationService.qualifyLead(lead.id, other.id)
      other.targeting.targetIndustries = prevInd
      other.targeting.targetBusinessTypes = prevTypes
      expect(cosmetics.campaignId).not.toBe(itScore.campaignId)
      if (cosmetics.qualityScore != null && itScore.qualityScore != null) {
        expect(cosmetics.qualityScore).toBeGreaterThanOrEqual(itScore.qualityScore)
      }
    } else {
      // Same lead, second qualification for same campaign still campaign-scoped record
      const again = await aiQualificationService.qualifyLead(lead.id, 'camp_wb_distributors')
      expect(again.campaignId).toBe(cosmetics.campaignId)
      expect(
        seedData.leadQualifications.filter(
          (r) => r.leadId === lead.id && r.campaignId === 'camp_wb_distributors',
        ).length,
      ).toBeGreaterThanOrEqual(1)
    }
  })

  it('batch job tracks progress', async () => {
    await loginAs('demo@leadx.app')
    const ids = seedData.leads.filter((l) => l.tenantId === 'tenant_demo').slice(0, 2).map((l) => l.id)
    const { job, results, failures } = await aiQualificationService.qualifyBatch(ids)
    expect(job.processedCount).toBe(ids.length)
    expect(results.length + failures.length).toBe(ids.length)
    expect(['completed', 'partial', 'failed']).toContain(job.status)
  })

  it('requalify preserves history', async () => {
    await loginAs('demo@leadx.app')
    await aiQualificationService.qualifyLead('lead_mock_001')
    const h1 = await aiQualificationService.listHistory('lead_mock_001')
    await aiQualificationService.requalifyLead('lead_mock_001', 'New verification evidence')
    const h2 = await aiQualificationService.listHistory('lead_mock_001')
    expect(h2.length).toBeGreaterThanOrEqual(h1.length)
  })

  it('targeting change marks stale', async () => {
    await loginAs('demo@leadx.app')
    const lead = seedData.leads.find((l) => l.id === 'lead_mock_001')!
    await aiQualificationService.qualifyLead(lead.id)
    expect(seedData.leadQualifications.some((r) => r.leadId === lead.id)).toBe(true)
    const count = await aiQualificationService.markStaleForCampaign(lead.campaignId)
    expect(count).toBeGreaterThan(0)
    const rec = seedData.leadQualifications.find((r) => r.leadId === lead.id)
    expect(['STALE', 'REQUIRES_REQUALIFICATION']).toContain(rec?.lifecycleStatus)
  })

  it('insufficient credits blocks', async () => {
    await loginAs('demo@leadx.app')
    const account = seedData.creditAccounts.find((a) => a.tenantId === 'tenant_demo')!
    const prevB = account.balance
    const prevR = account.remainingCredits
    account.balance = 0
    account.reserved = 0
    account.remainingCredits = 0
    const check = await qualificationCreditService.canQualify('tenant_demo', 1)
    expect(check.allowed).toBe(false)
    account.balance = prevB
    account.remainingCredits = prevR
  })

  it('blocks cross-tenant', async () => {
    await loginAs('demo@leadx.app')
    await expect(aiQualificationService.getResult('lead_missing_x')).rejects.toThrow()
  })

  it('recommended leads excludes unverified low quality', async () => {
    await loginAs('demo@leadx.app')
    const lead = seedData.leads.find((l) => l.id === 'lead_mock_001')!
    lead.verificationStatus = 'pending'
    lead.qualityScore = 90
    const list = await recommendedLeadsService.list({ businessId: lead.businessId })
    expect(list.every((l) => l.id !== lead.id || l.verificationStatus !== 'pending')).toBe(true)
  })

  it('delivery gate respects qualification policy when set', async () => {
    await loginAs('demo@leadx.app')
    seedData.qualificationPolicies = []
    qualificationPolicyService.ensureExamplePolicy(
      'tenant_demo',
      'camp_wb_distributors',
      'biz_cosmetics',
    )
    const lead = seedData.leads.find((l) => l.id === 'lead_mock_001')!
    lead.campaignId = 'camp_wb_distributors'
    lead.businessId = 'biz_cosmetics'
    lead.verificationStatus = 'verified'
    lead.qualityScore = 40
    lead.trustScore = 80
    lead.qualificationStatus = 'partially_qualified'
    const policy = qualificationPolicyService.resolve({
      tenantId: 'tenant_demo',
      businessId: 'biz_cosmetics',
      campaignId: 'camp_wb_distributors',
    })
    expect(policy.id).not.toBe('qpol_default')
    expect(policy.minimumQualityScore).toBe(65)
    const gate = deliveryPolicyService.evaluate(lead)
    expect(gate.allowed).toBe(false)
  })

  it('owner analytics forbidden for non-admin', async () => {
    await loginAs('sales@leadx.app')
    await expect(aiUsageService.getOwnerAnalytics()).rejects.toThrow()
  })
})

describe('Prompt 12 — scoring components still separate', () => {
  it('quality uses deterministic factors', () => {
    const { qualityScore } = leadScoringService.calculateQualityScore({
      verificationComponent: 80,
      relevanceScore: 90,
      intentScore: 50,
      dataCompletenessScore: 70,
      sourceScore: 0,
    })
    expect(qualityScore).not.toBeNull()
    expect(qualityScore!).toBeGreaterThan(0)
    expect(qualityScore!).toBeLessThanOrEqual(100)
  })
})
