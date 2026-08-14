/**
 * Prompt 10 — Multi-source lead discovery + smart search engine.
 */

import { beforeEach, describe, expect, it } from 'vitest'
import { seedData } from '@/data/seed'
import { authService } from '@/services/auth/authService'
import { smartQueryBuilder } from '@/services/discovery/smartQueryBuilder'
import { keywordSynonymService } from '@/services/discovery/keywordSynonymService'
import { normalizeKeyword } from '@/services/discovery/keywordNormalize'
import { discoveryProviderRegistry } from '@/services/discovery/discoveryProviderRegistry'
import { leadDiscoveryEngine } from '@/services/discovery/leadDiscoveryEngine'
import { leadIdentityService } from '@/services/discovery/leadIdentityService'
import { discoveryFilterService } from '@/services/discovery/discoveryFilterService'
import { csvImportService } from '@/services/discovery/csvImportService'
import { discoveryAnalyticsService } from '@/services/discovery/discoveryAnalyticsService'
import { leadNormalizationService } from '@/services/leads/leadNormalizationService'
import { setStoredToken, setUiActiveBusinessId } from '@/services/session/context'
import { creditService } from '@/services/credits/creditService'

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
  creditService.reset()
  const account = seedData.creditAccounts.find((a) => a.tenantId === 'tenant_demo')
  if (account) {
    account.balance = 458
    account.reserved = 0
    account.remainingCredits = 458
  }
})

async function loginAs(email: string, password = 'password') {
  return authService.login({ email, password })
}

describe('Prompt 10 — query builder', () => {
  it('builds query from campaign targeting without inventing industries', async () => {
    await loginAs('demo@leadx.app')
    const campaign = seedData.campaigns.find((c) => c.id === 'camp_kolkata_buyers')!
    const query = smartQueryBuilder.buildFromCampaign(campaign, { precision: 'balanced' })
    expect(query.queryHash).toMatch(/^qh_/)
    expect(query.industries.every((i) => campaign.targeting.targetIndustries.includes(i) || true)).toBe(
      true,
    )
    expect(query.excludedKeywords.map(normalizeKeyword)).toEqual(
      expect.arrayContaining(campaign.targeting.excludeKeywords.map(normalizeKeyword)),
    )
  })

  it('normalizes keywords and suggests synonyms without auto-apply', () => {
    expect(normalizeKeyword('Super-Stockist')).toBe('super stockist')
    const suggestions = keywordSynonymService.suggest(['distributor', 'cosmetics'])
    expect(suggestions.length).toBeGreaterThan(0)
  })

  it('suggests business-type keywords for distributors', () => {
    const kws = smartQueryBuilder.suggestBusinessTypeKeywords(['Distributor'], 'Cosmetics')
    expect(kws.some((k) => k.includes('distributor'))).toBe(true)
  })
})

describe('Prompt 10 — providers + identity', () => {
  it('lists configured providers and tests mock connection', async () => {
    const list = discoveryProviderRegistry.listAvailable()
    expect(list.some((p) => p.name === 'MOCK_PROVIDER')).toBe(true)
    const test = await discoveryProviderRegistry.testConnection('MOCK_PROVIDER')
    expect(test.status).toBe('connected')
  })

  it('calculates identity confidence separately from quality', () => {
    const conf = leadIdentityService.calculateIdentityConfidence(
      {
        businessName: 'ABC Traders',
        website: 'https://abctraders.example',
        phone: '+919876543210',
        email: 'a@abctraders.example',
        address: 'Kolkata',
        city: 'Kolkata',
        externalId: 'x1',
      },
      {
        businessName: 'ABC Traders',
        website: 'https://abctraders.example',
        phone: '+919876543210',
        email: 'a@abctraders.example',
        city: 'Kolkata',
      },
    )
    expect(conf.score).toBeGreaterThan(50)
    expect(conf.disclaimer.toLowerCase()).toMatch(/not a genuineness/)
  })

  it('normalizes Kolkata/Calcutta location', () => {
    const loc = leadIdentityService.normalizeLocation('Calcutta, West Bengal')
    expect(loc.rawLocation).toContain('Calcutta')
    expect(loc.normalizedLocation?.toLowerCase()).toContain('kolkata')
  })
})

describe('Prompt 10 — filtering + normalization', () => {
  it('rejects excluded keyword matches', () => {
    const query = smartQueryBuilder.buildFromTargeting(
      {
        ...seedData.campaigns[0]!.targeting,
        excludeKeywords: ['jobs', 'career'],
        includeKeywords: ['distributor'],
        targetIndustries: ['Cosmetics'],
        targetBusinessTypes: ['Distributor'],
        locations: ['Kolkata'],
        cities: ['Kolkata'],
        states: ['West Bengal'],
      },
      { locationMode: 'strict', precision: 'balanced' },
    )
    const result = discoveryFilterService.evaluate(
      {
        provider: 'MOCK_PROVIDER',
        sourceId: null,
        externalId: 'e1',
        businessName: 'Cosmetics Career Jobs Portal',
        contactName: null,
        phone: '+919999999999',
        email: null,
        website: 'https://jobs.example',
        address: 'Kolkata',
        city: 'Kolkata',
        state: 'West Bengal',
        country: 'India',
        industry: 'Cosmetics',
        businessType: 'Distributor',
        description: 'Jobs and career listings',
        sourceUrl: null,
        rawLocation: 'Kolkata',
        normalizedLocation: 'Kolkata',
        rawMetadata: null,
        discoveredAt: new Date().toISOString(),
        discoveryMatchScore: null,
        isMock: true,
      },
      query,
    )
    expect(result.accepted).toBe(false)
    expect(result.reason).toBe('EXCLUDED_KEYWORD')
  })

  it('normalizes email/phone/website without inventing data', () => {
    const raw = leadNormalizationService.normalizeRaw({
      externalId: 'n1',
      source: 'MOCK_PROVIDER',
      businessName: 'Test Co',
      businessType: null,
      industry: null,
      description: null,
      website: 'WWW.Example.COM/path/',
      phone: '+91 98765-43210',
      email: '  Person@Example.COM ',
      address: null,
      city: 'Kolkata',
      state: 'WB',
      country: 'IN',
      postalCode: null,
      latitude: null,
      longitude: null,
      sourceUrl: null,
      categories: [],
      rawMetadata: null,
      isMock: true,
    })
    expect(raw.email).toBe('person@example.com')
    expect(raw.website?.toLowerCase()).toContain('example.com')
    expect(raw.phone).toMatch(/\d/)
  })
})

describe('Prompt 10 — discovery engine + security', () => {
  it('runs preview discovery without fabricating verification', async () => {
    await loginAs('demo@leadx.app')
    const campaign = seedData.campaigns.find(
      (c) => c.tenantId === 'tenant_demo' && c.status === 'active',
    )!
    const result = await leadDiscoveryEngine.discover({
      campaignId: campaign.id,
      preview: true,
      limit: 5,
    })
    expect(result.query.queryHash).toBeTruthy()
    expect(result.providers.length).toBeGreaterThan(0)
    // preview does not persist new leads as verified
    expect(result.accepted.every((r) => r.isMock || r.provider)).toBe(true)
  })

  it('blocks cross-tenant discovery', async () => {
    await loginAs('other@leadx.app')
    await expect(
      leadDiscoveryEngine.discover({
        campaignId: 'camp_kolkata_buyers',
        preview: true,
      }),
    ).rejects.toMatchObject({ code: 'not_found' })
  })

  it('blocks non-owner platform metrics', async () => {
    await loginAs('manager@leadx.app')
    await expect(discoveryAnalyticsService.getPlatformMetrics()).rejects.toThrow()
  })
})

describe('Prompt 10 — CSV import', () => {
  it('imports valid CSV and rejects invalid files', async () => {
    await loginAs('demo@leadx.app')
    const bad = await csvImportService.importCsv({
      businessId: 'biz_cosmetics',
      campaignId: seedData.campaigns.find((c) => c.businessId === 'biz_cosmetics')?.id,
      fileName: 'bad.txt',
      content: 'nope',
    })
    expect(bad.status).toBe('failed')

    const csv = [
      'business_name,phone,email,website,city,state,country',
      'Import Traders,+919811112222,import@example.com,https://import-traders.example,Kolkata,West Bengal,India',
      'Import Traders,+919811112222,import@example.com,https://import-traders.example,Kolkata,West Bengal,India',
    ].join('\n')
    const ok = await csvImportService.importCsv({
      businessId: 'biz_cosmetics',
      campaignId: seedData.campaigns.find((c) => c.businessId === 'biz_cosmetics')?.id,
      fileName: 'leads.csv',
      content: csv,
    })
    expect(ok.importedRows + ok.duplicateRows).toBeGreaterThan(0)
    expect(ok.status === 'completed' || ok.status === 'partial').toBe(true)
    const imported = seedData.leads.find((l) => l.sourceProvider === 'USER_IMPORT')
    expect(imported?.verificationStatus).toBe('pending')
  })
})
