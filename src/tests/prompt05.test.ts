/**
 * Prompt 05 — Lead Verification Engine tests.
 */

import { beforeEach, describe, expect, it } from 'vitest'
import { seedData } from '@/data/seed'
import { authService } from '@/services/auth/authService'
import { verificationQueueService } from '@/services/verification/verificationQueueService'
import { verificationRuleEngine } from '@/services/verification/verificationRuleEngine'
import { verificationScoreService } from '@/services/verification/verificationScoreService'
import { verificationCreditService } from '@/services/verification/verificationCreditService'
import { verificationRateLimiter } from '@/services/verification/verificationRateLimiter'
import {
  checkBusinessIdentity,
  checkEmail,
  checkIndustry,
  checkLocation,
  checkPhone,
  checkSource,
  checkWebsite,
  checkDomainConsistency,
  runAllChecks,
} from '@/services/verification/checks'
import { MockVerificationProvider, ProviderUnavailableError } from '@/services/verification/mock'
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
  verificationRateLimiter.reset()
  verificationCreditService.reset()
})

async function loginAs(email: string, password = 'password') {
  return authService.login({ email, password })
}

function baseLead(overrides: Partial<Lead> = {}): Lead {
  const now = new Date().toISOString()
  return {
    id: 'lead_test_verify',
    tenantId: 'tenant_demo',
    businessId: 'biz_cosmetics',
    campaignId: 'camp_wb_distributors',
    businessName: 'Demo Cosmetics Distributor 01',
    companyName: 'Demo Cosmetics Distributor 01',
    contactName: null,
    description: 'Test lead',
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
    status: 'draft',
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
    },
    creditsUsed: 0,
    creditsRemainingPlaceholder: null,
    priority: 'normal',
    activatedAt: null,
    pausedAt: null,
    archivedAt: null,
    currentTargetingVersionId: null,
    createdAt: now,
    updatedAt: now,
  }
}

describe('VERIFICATION CHECKS', () => {
  it('validates business identity, website, email, phone', () => {
    const lead = baseLead()
    expect(checkBusinessIdentity(lead).status).toBe('pass')
    expect(checkWebsite(lead).status).toBe('pass')
    expect(checkEmail(lead).status).toBe('pass')
    expect(checkPhone(lead).status).toBe('pass')
  })

  it('does not fail when website/email/phone missing', () => {
    const lead = baseLead({ website: null, email: null, phone: null })
    expect(checkWebsite(lead).status).toBe('not_checked')
    expect(checkEmail(lead).status).toBe('not_checked')
    expect(checkPhone(lead).status).toBe('not_checked')
  })

  it('matches location and industry against campaign', () => {
    const lead = baseLead()
    const campaign = baseCampaign()
    expect(checkLocation(lead, campaign.targeting).status).toBe('pass')
    expect(checkIndustry(lead, campaign.targeting).status).toBe('pass')
  })

  it('flags weak industry relevance without inventing failure as business invalidity alone', () => {
    const lead = baseLead({ industry: 'Restaurant' })
    const campaign = baseCampaign()
    expect(checkIndustry(lead, campaign.targeting).status).toBe('fail')
  })

  it('checks source provenance and domain consistency', () => {
    const lead = baseLead()
    expect(checkSource(lead, null).status).toBe('pass')
    expect(checkDomainConsistency(lead).status).toBe('pass')
  })
})

describe('RULE ENGINE + SCORE', () => {
  it('produces verified evaluation for strong evidence', () => {
    const lead = baseLead()
    const campaign = baseCampaign()
    const outcomes = runAllChecks({
      lead,
      campaign,
      sourceRecord: null,
      duplicates: [],
      checkTypes: [
        'business_identity',
        'source',
        'location',
        'industry',
        'website',
        'email',
        'phone',
        'domain',
        'duplicate',
        'business_type',
      ],
    })
    const evaluation = verificationRuleEngine.evaluateLead({
      leadId: lead.id,
      tenantId: lead.tenantId,
      jobId: 'job_test',
      outcomes,
      profileId: 'standard',
    })
    expect(['verified', 'partially_verified']).toContain(evaluation.status)
    expect(evaluation.passedChecks.length).toBeGreaterThan(3)
    expect(evaluation.explanation).not.toMatch(/100%|guaranteed/i)
    if (evaluation.confidenceScore != null) {
      expect(evaluation.confidenceScore).toBeGreaterThanOrEqual(0)
      expect(evaluation.confidenceScore).toBeLessThanOrEqual(100)
    }
  })

  it('returns unverifiable without inventing a score when provider down', () => {
    const evaluation = verificationRuleEngine.evaluateLead({
      leadId: 'x',
      tenantId: 't',
      jobId: 'j',
      outcomes: [],
      profileId: 'standard',
      providerUnavailable: true,
    })
    expect(evaluation.status).toBe('unverifiable')
    expect(evaluation.confidenceScore).toBeNull()
  })

  it('score service returns null with insufficient evidence', () => {
    const score = verificationScoreService.computeConfidence({
      outcomes: [
        {
          checkType: 'website',
          status: 'not_checked',
          evidence: '',
          source: 'x',
          sourceUrl: null,
          metadata: null,
          weightContribution: 0,
        },
      ],
      status: 'partially_verified',
    })
    expect(score).toBeNull()
  })
})

describe('MOCK PROVIDER SCENARIOS', () => {
  it('throws unavailable for unavailable hint', async () => {
    const provider = new MockVerificationProvider()
    await expect(
      provider.collectEvidence!({
        lead: baseLead({ businessName: 'Demo unavailable provider_down' }),
        campaign: baseCampaign(),
        sourceRecord: null,
        duplicates: [],
        checkTypes: ['business_identity'],
      }),
    ).rejects.toBeInstanceOf(ProviderUnavailableError)
  })

  it('injects fail signals for contradict hint', async () => {
    const provider = new MockVerificationProvider()
    const outcomes = await provider.collectEvidence!({
      lead: baseLead({ businessName: 'Demo contradict force_fail Cosmetics' }),
      campaign: baseCampaign(),
      sourceRecord: null,
      duplicates: [],
      checkTypes: ['business_identity', 'industry'],
    })
    expect(outcomes.some((o) => o.status === 'fail')).toBe(true)
  })
})

describe('VERIFICATION JOBS + SECURITY', () => {
  it('verifies seed lead and writes evidence/history', async () => {
    await loginAs('demo@leadx.app')
    const job = await verificationQueueService.enqueueLead('lead_mock_001')
    expect(['completed', 'partial']).toContain(job.status)
    const lead = seedData.leads.find((l) => l.id === 'lead_mock_001')!
    expect([
      'verified',
      'partially_verified',
      'failed',
      'unverifiable',
      'unavailable',
    ]).toContain(lead.verificationStatus)
    expect(lead.verificationStatus).not.toBe('pending')

    const result = await verificationQueueService.getResult('lead_mock_001')
    expect(result).toBeTruthy()
    expect(result!.explanation).not.toMatch(/guaranteed buyer|100% genuine/i)

    const evidence = await verificationQueueService.listEvidence('lead_mock_001')
    expect(evidence.length).toBeGreaterThan(0)

    const history = await verificationQueueService.listHistory('lead_mock_001')
    expect(history.length).toBeGreaterThan(0)

    const freshness = await verificationQueueService.getFreshness('lead_mock_001')
    expect(freshness).toBeTruthy()
  })

  it('re-verification appends history', async () => {
    await loginAs('demo@leadx.app')
    await verificationQueueService.enqueueLead('lead_mock_002')
    const before = (await verificationQueueService.listHistory('lead_mock_002')).length
    await verificationQueueService.reverifyLead('lead_mock_002')
    const after = (await verificationQueueService.listHistory('lead_mock_002')).length
    expect(after).toBeGreaterThan(before)
  })

  it('blocks cross-tenant verification', async () => {
    await loginAs('other@leadx.app')
    await expect(verificationQueueService.enqueueLead('lead_mock_001')).rejects.toMatchObject({
      code: 'not_found',
    })
  })

  it('blocks sales from verifying', async () => {
    await loginAs('viewer@leadx.app')
    await expect(verificationQueueService.enqueueLead('lead_mock_001')).rejects.toMatchObject({
      code: 'forbidden',
    })
  })

  it('credit check foundation works', async () => {
    const ok = await verificationCreditService.canVerify('tenant_demo', 1)
    expect(ok.allowed).toBe(true)
    const estimate = await verificationCreditService.estimateCost(5)
    expect(estimate.estimatedCredits).toBeGreaterThan(0)
  })

  it('batch verification respects selection', async () => {
    await loginAs('demo@leadx.app')
    const jobs = await verificationQueueService.enqueueSelected([
      'lead_mock_001',
      'lead_mock_002',
    ])
    expect(jobs.length).toBe(2)
  })
})
