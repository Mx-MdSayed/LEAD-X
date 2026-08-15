/**
 * Prompt 04 — Lead Discovery Engine tests.
 * Run: npm test
 */

import { beforeEach, describe, expect, it } from 'vitest'
import { seedData } from '@/data/seed'
import { authService } from '@/services/auth/authService'
import { campaignService } from '@/services/campaigns/campaignService'
import {
  leadDiscoveryService,
  leadDiscoveryJobService,
  leadService,
} from '@/services/leads/leadDiscoveryService'
import { leadNormalizationService } from '@/services/leads/leadNormalizationService'
import { leadDeduplicationService } from '@/services/leads/leadDeduplicationService'
import { leadDiscoveryRateLimiter } from '@/services/leads/leadDiscoveryRateLimiter'
import { MockLeadDataProvider } from '@/services/leads/mock'
import { GenericExternalProviderAdapter } from '@/services/leads/external'
import { creditCheckService } from '@/services/credits/creditCheckService'
import { setStoredToken, setUiActiveBusinessId } from '@/services/session/context'
import { AppError } from '@/lib/errors'
import type { RawLeadRecord } from '@/types'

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
  leadDiscoveryRateLimiter.reset()
})

async function loginAs(email: string, password = 'password') {
  return authService.login({ email, password })
}

function sampleRaw(overrides: Partial<RawLeadRecord> = {}): RawLeadRecord {
  return {
    externalId: 'mock_test_001',
    source: 'MOCK_PROVIDER',
    businessName: '  Demo Cosmetics Distributor 01  ',
    businessType: 'Distributor',
    industry: 'Cosmetics',
    description: 'Test',
    website: 'WWW.Example.TEST/path/',
    phone: '+91 (900) 001-0001',
    email: 'Demo@Example.TEST',
    address: '  Park Street  ',
    city: 'Kolkata',
    state: 'wb',
    country: 'in',
    postalCode: '700016',
    latitude: null,
    longitude: null,
    sourceUrl: null,
    categories: ['cosmetics'],
    rawMetadata: null,
    isMock: true,
    ...overrides,
  }
}

describe('PROVIDER', () => {
  it('mock provider returns labeled mock records', async () => {
    const provider = new MockLeadDataProvider()
    const result = await provider.searchBusinesses({
      query: 'cosmetics distributor',
      locations: ['West Bengal'],
      industries: ['Cosmetics'],
      limit: 20,
    })
    expect(result.provider).toBe('MOCK_PROVIDER')
    expect(result.records.length).toBeGreaterThan(0)
    expect(result.records.every((r) => r.isMock && r.source === 'MOCK_PROVIDER')).toBe(true)
    expect(result.records.every((r) => !r.email || r.email.endsWith('.test') || r.email.includes('example'))).toBe(
      true,
    )
  })

  it('external adapter falls back in development', async () => {
    const adapter = new GenericExternalProviderAdapter()
    const result = await adapter.searchBusinesses({
      query: 'distributor',
      locations: ['West Bengal'],
      limit: 5,
    })
    expect(result.records.length).toBeGreaterThan(0)
  })
})

describe('NORMALIZATION', () => {
  it('normalizes email, phone, website, and places', () => {
    const normalized = leadNormalizationService.normalizeRaw(sampleRaw())
    expect(normalized.businessName).toBe('Demo Cosmetics Distributor 01')
    expect(normalized.email).toBe('demo@example.test')
    expect(normalized.phone).toContain('9000010001')
    expect(normalized.website).toMatch(/^https:\/\//)
    expect(normalized.state).toBe('West Bengal')
    expect(normalized.country).toBe('India')
  })

  it('rejects empty business names as invalid', () => {
    expect(
      leadNormalizationService.isBasicallyValid(sampleRaw({ businessName: '   ' })),
    ).toBe(false)
  })
})

describe('DEDUPLICATION', () => {
  it('matches exact external id', () => {
    const match = leadDeduplicationService.findMatch(sampleRaw({ externalId: 'ext_1' }), [
      {
        id: 'lead_a',
        businessName: 'Other',
        companyName: 'Other',
        email: null,
        phone: null,
        website: null,
        city: null,
        state: null,
        sourceRecordId: 'ext_1',
        sourceRef: 'ext_1',
      },
    ])
    expect(match?.matchType).toBe('exact')
  })

  it('matches same website domain as probable/exact signal', () => {
    const match = leadDeduplicationService.findMatch(
      sampleRaw({
        externalId: 'x1',
        website: 'https://mock.leadx.local/demo-cosmetics-01',
        email: 'a@example.test',
        phone: '+919000010001',
      }),
      [
        {
          id: 'lead_b',
          businessName: 'Demo Cosmetics Distributor 01',
          companyName: 'Demo Cosmetics Distributor 01',
          email: 'a@example.test',
          phone: '+919000010001',
          website: 'https://mock.leadx.local/demo-cosmetics-01',
          city: 'Kolkata',
          state: 'West Bengal',
          sourceRecordId: 'different',
          sourceRef: 'different',
        },
      ],
    )
    expect(match).toBeTruthy()
    expect(['exact', 'probable']).toContain(match!.matchType)
  })

  it('does not treat similar names alone as exact', () => {
    const match = leadDeduplicationService.findMatch(
      sampleRaw({
        externalId: 'x2',
        businessName: 'Demo Cosmetics Distributor 01 Branch',
        website: 'https://mock.leadx.local/branch',
        email: 'branch@example.test',
        phone: '+919000010099',
      }),
      [
        {
          id: 'lead_c',
          businessName: 'Demo Cosmetics Distributor 01',
          companyName: 'Demo Cosmetics Distributor 01',
          email: 'demo01@example.test',
          phone: '+919000010001',
          website: 'https://mock.leadx.local/demo-cosmetics-01',
          city: 'Kolkata',
          state: 'West Bengal',
          sourceRecordId: 'other',
          sourceRef: 'other',
        },
      ],
    )
    expect(match == null || match.matchType !== 'exact').toBe(true)
  })
})

describe('DISCOVERY JOBS', () => {
  it('blocks draft campaign discovery', async () => {
    await loginAs('demo@leadx.app')
    await expect(
      leadDiscoveryService.discoverCampaignLeads('camp_wb_distributors'),
    ).rejects.toMatchObject({ code: 'campaign_not_active' })
  })

  it('runs discovery on active campaign and creates pending leads', async () => {
    await loginAs('demo@leadx.app')
    const before = seedData.leads.filter((l) => l.campaignId === 'camp_kolkata_buyers').length
    const summary = await leadDiscoveryService.discoverCampaignLeads('camp_kolkata_buyers')
    expect(summary.jobId).toBeTruthy()
    expect(summary.verification).toBe('pending')
    expect(summary.newLeads + summary.duplicates).toBeGreaterThanOrEqual(0)

    const after = seedData.leads.filter((l) => l.campaignId === 'camp_kolkata_buyers')
    expect(after.length).toBeGreaterThanOrEqual(before)
    const created = after.filter((l) => l.discoveryJobId === summary.jobId)
    for (const lead of created) {
      expect(lead.verificationStatus).toBe('pending')
      expect(lead.qualityScore).toBeNull()
      expect(lead.status).toBe('discovered')
      expect(lead.isMock).toBe(true)
      expect(lead.sourceProvider).toBe('MOCK_PROVIDER')
    }

    const job = await leadDiscoveryJobService.getJob(summary.jobId)
    expect(['completed', 'partial']).toContain(job.status)
  })

  it('preview does not persist production leads', async () => {
    await loginAs('demo@leadx.app')
    const before = seedData.leads.length
    const preview = await leadDiscoveryService.previewDiscovery('camp_kolkata_buyers')
    expect(preview.preview).toBe(true)
    expect(preview.message).toMatch(/not a verification guarantee/i)
    expect(seedData.leads.length).toBe(before)
  })

  it('paused and archived campaigns cannot discover', async () => {
    await loginAs('demo@leadx.app')
    await campaignService.pauseCampaign('camp_kolkata_buyers')
    await expect(
      leadDiscoveryService.discoverCampaignLeads('camp_kolkata_buyers'),
    ).rejects.toMatchObject({ code: 'campaign_not_active' })
    await campaignService.resumeCampaign('camp_kolkata_buyers')
    await campaignService.archiveCampaign('camp_kolkata_buyers')
    await expect(
      leadDiscoveryService.discoverCampaignLeads('camp_kolkata_buyers'),
    ).rejects.toMatchObject({ code: 'campaign_not_active' })
    await campaignService.restoreCampaign('camp_kolkata_buyers')
    await campaignService.activateCampaign('camp_kolkata_buyers')
  })

  it('rate-limits concurrent discovery for same campaign', async () => {
    await loginAs('demo@leadx.app')
    const lockKey = 'discover:camp_kolkata_buyers'
    expect(leadDiscoveryRateLimiter.tryAcquire(lockKey)).toBe(true)
    expect(leadDiscoveryRateLimiter.tryAcquire(lockKey)).toBe(false)
    leadDiscoveryRateLimiter.release(lockKey)
  })
})

describe('SECURITY + CREDITS', () => {
  it('hides other-tenant leads', async () => {
    await loginAs('other@leadx.app')
    await expect(leadService.getLead('lead_mock_001')).rejects.toMatchObject({
      code: 'not_found',
    })
  })

  it('blocks sales from discovering', async () => {
    await loginAs('viewer@leadx.app')
    await expect(
      leadDiscoveryService.discoverCampaignLeads('camp_kolkata_buyers'),
    ).rejects.toMatchObject({ code: 'forbidden' })
  })

  it('credit check foundation works', async () => {
    const ok = await creditCheckService.canDiscover('tenant_demo')
    expect(ok.allowed).toBe(true)

    const account = seedData.creditAccounts.find((a) => a.tenantId === 'tenant_demo')!
    const prevRemaining = account.remainingCredits
    const prevUsed = account.usedCredits
    account.remainingCredits = 0
    account.usedCredits = account.monthlyLimit ?? 0
    const blocked = await creditCheckService.canDiscover('tenant_demo')
    expect(blocked.allowed).toBe(false)
    expect(blocked.reason).toMatch(/Insufficient lead credits/i)
    account.remainingCredits = prevRemaining
    account.usedCredits = prevUsed
  })

  it('throws AppError on insufficient credits when starting job', async () => {
    await loginAs('demo@leadx.app')
    const account = seedData.creditAccounts.find((a) => a.tenantId === 'tenant_demo')!
    const prevRemaining = account.remainingCredits
    const prevUsed = account.usedCredits
    account.remainingCredits = 0
    account.usedCredits = account.monthlyLimit ?? 0
    await expect(
      leadDiscoveryJobService.createJob({ campaignId: 'camp_kolkata_buyers' }),
    ).rejects.toBeInstanceOf(AppError)
    account.remainingCredits = prevRemaining
    account.usedCredits = prevUsed
  })
})
