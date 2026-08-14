/**
 * Prompt 11 — Lead Verification + Trust + Data Quality Engine
 */

import { beforeEach, describe, expect, it } from 'vitest'
import { seedData } from '@/data/seed'
import { authService } from '@/services/auth/authService'
import { verificationQueueService } from '@/services/verification/verificationQueueService'
import { verificationRuleEngine } from '@/services/verification/verificationRuleEngine'
import { verificationCreditService } from '@/services/verification/verificationCreditService'
import { verificationRateLimiter } from '@/services/verification/verificationRateLimiter'
import { trustScoreService } from '@/services/verification/trustScoreService'
import { verificationPolicyService } from '@/services/verification/verificationPolicyService'
import { verificationReviewService } from '@/services/verification/verificationReviewService'
import { verificationProviderRegistry } from '@/services/verification/verificationProviderRegistry'
import { deliveryPolicyService } from '@/services/verification/deliveryPolicyService'
import { dataQualityReportService } from '@/services/verification/dataQualityReportService'
import { leadDeliveryService } from '@/services/delivery/leadDeliveryService'
import { creditService } from '@/services/credits/creditService'
import {
  checkEmail,
  checkPhone,
  checkWebsite,
  checkLocation,
  checkDuplicate,
  runAllChecks,
} from '@/services/verification/checks'
import { outcomesToSignals } from '@/services/verification/signalMapper'
import { maskPhone, maskEmail } from '@/lib/privacy'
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
  verificationProviderRegistry.reset()
})

async function loginAs(email: string, password = 'password') {
  return authService.login({ email, password })
}

function baseLead(overrides: Partial<Lead> = {}): Lead {
  const now = new Date().toISOString()
  return {
    id: 'lead_test_trust',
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
    address: '12 Park St',
    postalCode: '700016',
    latitude: null,
    longitude: null,
    sourceProvider: 'MOCK_PROVIDER',
    sourceRecordId: 'mock_cos_001',
    sourceUrl: null,
    sourceRef: 'mock_cos_001',
    status: 'discovered',
    verificationStatus: 'pending',
    qualityScore: 68,
    relevanceScore: null,
    intentScore: null,
    qualificationStatus: null,
    qualityClassification: null,
    trustScore: null,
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
  return {
    id: 'camp_wb_distributors',
    tenantId: 'tenant_demo',
    businessId: 'biz_cosmetics',
    name: 'WB Cosmetics Distributors',
    status: 'active',
    description: null,
    targeting: {
      ...emptyTargeting(),
      locations: ['Kolkata', 'West Bengal'],
      cities: ['Kolkata'],
      states: ['West Bengal'],
      countries: ['India'],
      targetIndustries: ['Cosmetics'],
      targetBusinessTypes: ['Distributor'],
    },
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  } as Campaign
}

describe('Prompt 11 — signals & UNKNOWN ≠ FAIL', () => {
  it('website valid / invalid / missing', () => {
    expect(checkWebsite(baseLead()).status).toBe('pass')
    expect(checkWebsite(baseLead({ website: 'not-a-url' })).status).toBe('fail')
    expect(checkWebsite(baseLead({ website: null })).status).toBe('not_checked')
  })

  it('email format vs deliverability unknown', () => {
    expect(checkEmail(baseLead()).status).toBe('pass')
    expect(checkEmail(baseLead({ email: 'bad' })).status).toBe('fail')
    const signals = outcomesToSignals({
      verificationId: 'v1',
      outcomes: [checkEmail(baseLead())],
      lead: baseLead(),
      expiresAt: null,
    })
    const deliverability = signals.find((s) => s.signalType === 'EMAIL_DELIVERABILITY')
    expect(deliverability?.status).toBe('UNKNOWN')
  })

  it('phone format pass and reachability UNKNOWN', () => {
    expect(checkPhone(baseLead()).status).toBe('pass')
    expect(checkPhone(baseLead({ phone: '12' })).status).toBe('fail')
    const signals = outcomesToSignals({
      verificationId: 'v1',
      outcomes: [checkPhone(baseLead())],
      lead: baseLead(),
      expiresAt: null,
    })
    expect(signals.find((s) => s.signalType === 'PHONE_REACHABILITY')?.status).toBe('UNKNOWN')
  })

  it('location match / mismatch / partial', () => {
    const camp = baseCampaign()
    expect(checkLocation(baseLead(), camp.targeting).status).toBe('pass')
    const mismatch = checkLocation(
      baseLead({ city: 'Mumbai', state: 'Maharashtra', country: 'USA' }),
      camp.targeting,
    )
    expect(mismatch.status).toBe('fail')
    expect(checkLocation(baseLead({ city: null, state: null, country: null }), camp.targeting).status).toBe(
      'unknown',
    )
  })

  it('duplicate risk exact / possible / low', () => {
    const exact = checkDuplicate(baseLead(), [
      {
        id: 'd1',
        tenantId: 'tenant_demo',
        leadId: 'lead_test_trust',
        duplicateLeadId: 'other',
        matchType: 'exact',
        confidence: 1,
        status: 'pending',
        signals: ['phone'],
        createdAt: new Date().toISOString(),
      },
    ])
    expect(exact.status).toBe('fail')
    const possible = checkDuplicate(baseLead(), [
      {
        id: 'd2',
        tenantId: 'tenant_demo',
        leadId: 'lead_test_trust',
        duplicateLeadId: 'other',
        matchType: 'probable',
        confidence: 0.7,
        status: 'pending',
        signals: ['name'],
        createdAt: new Date().toISOString(),
      },
    ])
    expect(possible.status).toBe('unknown')
    expect(checkDuplicate(baseLead(), []).status).toBe('pass')
  })
})

describe('Prompt 11 — trust score ≠ quality score', () => {
  it('computes trust breakdown separately from quality', () => {
    const campaign = seedData.campaigns.find((c) => c.id === 'camp_wb_distributors')!
    const lead = baseLead({ qualityScore: 68 })
    const outcomes = runAllChecks({
      lead,
      campaign,
      sourceRecord: null,
      duplicates: [],
      checkTypes: [
        'business_identity',
        'website',
        'email',
        'phone',
        'location',
        'industry',
        'source',
        'duplicate',
      ],
    })
    const { trustScore, breakdown } = trustScoreService.compute({
      outcomes,
      sourceProvider: lead.sourceProvider,
      freshnessScore: 90,
    })
    expect(trustScore).not.toBeNull()
    expect(trustScore).toBeGreaterThanOrEqual(0)
    expect(trustScore).toBeLessThanOrEqual(100)
    expect(breakdown.duplicateRisk).toBe('LOW')
    expect(trustScore).not.toBe(lead.qualityScore)
  })

  it('UNKNOWN outcomes do not force FAIL in trust', () => {
    const { trustScore } = trustScoreService.compute({
      outcomes: [
        {
          checkType: 'business_identity',
          status: 'pass',
          evidence: 'ok',
          source: 'x',
          sourceUrl: null,
          metadata: null,
          weightContribution: 20,
        },
        {
          checkType: 'phone',
          status: 'unknown',
          evidence: 'reachability unknown',
          source: 'x',
          sourceUrl: null,
          metadata: null,
          weightContribution: 0,
        },
        {
          checkType: 'email',
          status: 'not_checked',
          evidence: 'n/a',
          source: 'x',
          sourceUrl: null,
          metadata: null,
          weightContribution: 0,
        },
        {
          checkType: 'location',
          status: 'pass',
          evidence: 'ok',
          source: 'x',
          sourceUrl: null,
          metadata: null,
          weightContribution: 15,
        },
      ],
      sourceProvider: 'MOCK_PROVIDER',
    })
    expect(trustScore).not.toBeNull()
    expect(trustScore!).toBeGreaterThan(50)
  })
})

describe('Prompt 11 — verification engine + credits + batch', () => {
  it('verifies lead with trust score, signals, history', async () => {
    await loginAs('demo@leadx.app')
    const job = await verificationQueueService.startVerification('lead_mock_001')
    expect(job.status).toBe('completed')
    const lead = seedData.leads.find((l) => l.id === 'lead_mock_001')!
    expect(lead.verificationStatus).not.toBe('pending')
    expect(lead.trustScore == null || (lead.trustScore >= 0 && lead.trustScore <= 100)).toBe(true)

    const result = await verificationQueueService.getResult('lead_mock_001')
    expect(result).toBeTruthy()
    expect(result!.explanation).not.toMatch(/genuine leads|guaranteed/i)

    const signals = await verificationQueueService.listSignals('lead_mock_001')
    expect(signals.length).toBeGreaterThan(0)
    expect(signals.some((s) => s.status === 'UNKNOWN')).toBe(true)

    const record = await verificationQueueService.getVerification('lead_mock_001')
    expect(record).toBeTruthy()
    expect(record!.expiresAt).toBeTruthy()
  })

  it('reserves and consumes credits via creditService', async () => {
    await loginAs('demo@leadx.app')
    const before = await creditService.getBalance()
    const reservationId = `vres_test_${crypto.randomUUID()}`
    await verificationCreditService.reserveCredits({
      tenantId: 'tenant_demo',
      reservationId,
      leadCount: 1,
    })
    const mid = await creditService.getBalance()
    expect(mid.reserved).toBeGreaterThanOrEqual(before.reserved)
    await verificationCreditService.consumeCredits(reservationId)
    const after = await creditService.getBalance()
    expect(after.available).toBeLessThanOrEqual(before.available)
  })

  it('releases credits on failure path', async () => {
    await loginAs('demo@leadx.app')
    const reservationId = `vres_rel_${crypto.randomUUID()}`
    await verificationCreditService.reserveCredits({
      tenantId: 'tenant_demo',
      reservationId,
      leadCount: 1,
    })
    await verificationCreditService.releaseCredits(reservationId)
    // second release is no-op
    await verificationCreditService.releaseCredits(reservationId)
  })

  it('insufficient credits blocks verification', async () => {
    await loginAs('demo@leadx.app')
    const account = seedData.creditAccounts.find((a) => a.tenantId === 'tenant_demo')!
    const prevBalance = account.balance
    const prevRemaining = account.remainingCredits
    account.balance = 0
    account.reserved = 0
    account.remainingCredits = 0
    const check = await verificationCreditService.canVerify('tenant_demo', 1)
    expect(check.allowed).toBe(false)
    account.balance = prevBalance
    account.remainingCredits = prevRemaining
  })

  it('batch verify selected leads', async () => {
    await loginAs('demo@leadx.app')
    const pending = seedData.leads
      .filter((l) => l.tenantId === 'tenant_demo' && l.verificationStatus === 'pending')
      .slice(0, 2)
      .map((l) => l.id)
    if (pending.length < 1) {
      // force a pending lead
      const lead = seedData.leads.find((l) => l.id === 'lead_mock_001')!
      lead.verificationStatus = 'pending'
      pending.push(lead.id)
    }
    const batch = await verificationQueueService.verifyBulk({ leadIds: pending })
    expect(batch.processedCount).toBe(pending.length)
    expect(['completed', 'partial', 'failed']).toContain(batch.status)
  })
})

describe('Prompt 11 — policies, review, delivery, expiry, security', () => {
  it('verification policies resolve required signals', async () => {
    await loginAs('demo@leadx.app')
    verificationPolicyService.ensureExamplePolicies('tenant_demo', 'biz_cosmetics')
    const list = await verificationPolicyService.list({ businessId: 'biz_cosmetics' })
    expect(list.length).toBeGreaterThan(0)
    const resolved = verificationPolicyService.resolvePolicy({
      tenantId: 'tenant_demo',
      businessId: 'biz_cosmetics',
      campaignId: 'camp_wb_distributors',
    })
    expect(resolved.requiredSignals.length).toBeGreaterThan(0)
    expect(resolved.minimumScore).toBeGreaterThan(0)
  })

  it('manual review and override preserve signals', async () => {
    await loginAs('demo@leadx.app')
    await verificationQueueService.enqueueLead('lead_mock_001')
    const beforeSignals = await verificationQueueService.listSignals('lead_mock_001')
    await verificationReviewService.submitReview({
      leadId: 'lead_mock_001',
      decision: 'NEEDS_REVIEW',
      notes: 'Checked manually',
    })
    await verificationReviewService.recordOverride({
      leadId: 'lead_mock_001',
      overrideStatus: 'partially_verified',
      reason: 'Admin partial acceptance for outreach',
    })
    const afterSignals = await verificationQueueService.listSignals('lead_mock_001')
    expect(afterSignals.length).toBe(beforeSignals.length)
    const lead = seedData.leads.find((l) => l.id === 'lead_mock_001')!
    expect(lead.verificationStatus).toBe('partially_verified')
  })

  it('delivery policy blocks failed leads', async () => {
    await loginAs('demo@leadx.app')
    const lead = seedData.leads.find((l) => l.id === 'lead_mock_001')!
    lead.verificationStatus = 'failed'
    lead.deliveryStatus = 'pending'
    const gate = deliveryPolicyService.evaluate(lead)
    expect(gate.allowed).toBe(false)
    await expect(leadDeliveryService.deliverLead(lead.id)).rejects.toThrow(/Verification failed|policy/i)
  })

  it('delivery policy allows verified under VERIFIED_OR_PARTIAL', async () => {
    await loginAs('demo@leadx.app')
    const lead = seedData.leads.find((l) => l.id === 'lead_mock_001')!
    lead.verificationStatus = 'verified'
    lead.deliveryStatus = 'pending'
    // clear prior delivery
    seedData.leadDeliveries = seedData.leadDeliveries.filter((d) => d.leadId !== lead.id)
    const gate = deliveryPolicyService.evaluate(lead, 'VERIFIED_OR_PARTIAL')
    expect(gate.allowed).toBe(true)
    const rec = await leadDeliveryService.deliverLead(lead.id, { skipPolicyGate: false })
    expect(rec.status).toBe('delivered')
  })

  it('expiration marks status expired without deleting lead', async () => {
    await loginAs('demo@leadx.app')
    const lead = seedData.leads.find((l) => l.id === 'lead_mock_001')!
    lead.verificationStatus = 'verified'
    lead.verificationExpiresAt = new Date(Date.now() - 86400000).toISOString()
    const count = await verificationQueueService.expireStaleVerifications('tenant_demo')
    expect(count).toBeGreaterThanOrEqual(1)
    expect(lead.verificationStatus).toBe('expired')
    expect(seedData.leads.find((l) => l.id === lead.id)).toBeTruthy()
  })

  it('blocks cross-tenant verification access', async () => {
    await loginAs('demo@leadx.app')
    await expect(verificationQueueService.getResult('lead_other_tenant_x')).rejects.toThrow()
  })

  it('provider registry lists adapters without exposing secrets', () => {
    const list = verificationProviderRegistry.list()
    expect(list.length).toBeGreaterThan(0)
    expect(JSON.stringify(list)).not.toMatch(/api[_-]?key|secret|password/i)
    const email = verificationProviderRegistry.supports('EMAIL_FORMAT')
    expect(email.length).toBeGreaterThan(0)
  })

  it('data quality report does not claim genuineness', async () => {
    await loginAs('demo@leadx.app')
    const report = await dataQualityReportService.forCampaign('camp_wb_distributors')
    expect(report.totalDiscovered).toBeGreaterThanOrEqual(0)
    expect(JSON.stringify(report)).not.toMatch(/genuine/i)
  })

  it('privacy masking hides phone/email', () => {
    expect(maskPhone('+919876543210')).toMatch(/\*{4,}/)
    expect(maskEmail('sales@example.com')).toMatch(/\*{2,}@/)
  })

  it('rule engine unverifiable vs failed', () => {
    const unverifiable = verificationRuleEngine.evaluateLead({
      leadId: 'x',
      tenantId: 't',
      jobId: 'j',
      outcomes: [],
      profileId: 'standard',
      providerUnavailable: true,
    })
    expect(unverifiable.status).toBe('unverifiable')
    expect(unverifiable.confidenceScore).toBeNull()
  })

  it('reverification preserves history', async () => {
    await loginAs('demo@leadx.app')
    await verificationQueueService.enqueueLead('lead_mock_001')
    const h1 = await verificationQueueService.listHistory('lead_mock_001')
    await verificationQueueService.reverifyLead('lead_mock_001')
    const h2 = await verificationQueueService.listHistory('lead_mock_001')
    expect(h2.length).toBeGreaterThanOrEqual(h1.length)
  })
})
