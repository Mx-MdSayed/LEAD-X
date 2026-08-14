/**
 * Prompt 03 — AI Campaign Builder + Targeting Engine tests.
 * Run: npm test
 */

import { beforeEach, describe, expect, it } from 'vitest'
import { seedData } from '@/data/seed'
import { authService } from '@/services/auth/authService'
import { campaignService } from '@/services/campaigns/campaignService'
import { aiCampaignBuilderService, validateRequirementText } from '@/services/ai/aiCampaignBuilderService'
import { MockAIProvider } from '@/services/ai/mock'
import { OpenAIProvider } from '@/services/ai/openai'
import { subscriptionLimitService } from '@/services/limits/subscriptionLimitService'
import { setStoredToken, setUiActiveBusinessId } from '@/services/session/context'
import { emptyTargeting } from '@/types/campaign'
import { AppError } from '@/lib/errors'
import { env } from '@/config/env'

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
})

async function loginAs(email: string, password = 'password') {
  return authService.login({ email, password })
}

const sampleBiz = {
  name: 'ABC Cosmetics',
  industry: 'Cosmetics',
  businessType: 'Manufacturer',
  description: 'Herbal personal care',
  products: ['Herbal Body Spray', 'Mosquito Repellent'],
  services: [] as string[],
  targetMarket: 'West Bengal',
  city: 'Kolkata',
  state: 'West Bengal',
  country: 'India',
}

function baseTargeting() {
  return {
    ...emptyTargeting(),
    targetLeadTypes: ['Distributor'],
    targetIndustries: ['Cosmetics'],
    locations: ['West Bengal'],
    states: ['West Bengal'],
    countries: ['India'],
    includeKeywords: ['cosmetics distributor'],
    qualificationCriteria: ['Active business'],
  }
}

describe('REQUIREMENT VALIDATION', () => {
  it('rejects empty and vague requirements', () => {
    expect(validateRequirementText('').ok).toBe(false)
    expect(validateRequirementText('I need leads.').ok).toBe(false)
    expect(validateRequirementText('I need leads.').suggestions?.length).toBeGreaterThan(0)
  })

  it('accepts meaningful natural language', () => {
    expect(
      validateRequirementText('I need cosmetics distributors in West Bengal.').ok,
    ).toBe(true)
  })
})

describe('MOCK AI', () => {
  it('analyzes cosmetics distributor example', async () => {
    const provider = new MockAIProvider()
    const result = await provider.analyzeCampaignRequirement({
      businessProfile: sampleBiz,
      naturalLanguageRequirement: 'I need cosmetics distributors in West Bengal.',
    })
    expect(result.suggestedCampaignName.toLowerCase()).toContain('west bengal')
    expect(result.targetLeadTypes).toContain('Distributor')
    expect(result.targetIndustry).toContain('Cosmetics')
    expect(result.states).toContain('West Bengal')
    expect(result.includeKeywords.some((k) => k.includes('distributor'))).toBe(true)
    expect(result.excludeKeywords).toContain('job')
    expect(result.confidence).toBeNull()
    expect(result.idealCustomerProfile.length).toBeGreaterThan(20)
  })

  it('understands multi-location herbal distributor example', async () => {
    const provider = new MockAIProvider()
    const result = await provider.analyzeCampaignRequirement({
      businessProfile: sampleBiz,
      naturalLanguageRequirement:
        'I sell herbal mosquito repellent products and want super stockists and distributors across Kolkata and North 24 Parganas.',
    })
    expect(result.targetLeadTypes).toEqual(
      expect.arrayContaining(['Super Stockist', 'Distributor']),
    )
    expect(result.cities).toEqual(expect.arrayContaining(['Kolkata', 'North 24 Parganas']))
    expect(result.products.some((p) => /mosquito|herbal/i.test(p))).toBe(true)
  })

  it('builder service rejects vague input before AI', async () => {
    await expect(
      aiCampaignBuilderService.analyzeRequirement({
        businessProfile: sampleBiz,
        naturalLanguageRequirement: 'I need leads.',
      }),
    ).rejects.toBeInstanceOf(AppError)
  })
})

describe('OPENAI ADAPTER', () => {
  it('falls back to mock in development when no server key', async () => {
    expect(env.isDevelopment).toBe(true)
    const provider = new OpenAIProvider()
    const result = await provider.analyzeCampaignRequirement({
      businessProfile: sampleBiz,
      naturalLanguageRequirement: 'I need cosmetics distributors in West Bengal.',
    })
    expect(result.targetLeadTypes.length).toBeGreaterThan(0)
    expect(result.confidence).toBeNull()
  })
})

describe('CAMPAIGN LIFECYCLE', () => {
  it('creates draft with targeting version and activity', async () => {
    await loginAs('demo@leadx.app')
    const created = await campaignService.createCampaign({
      businessId: 'biz_cosmetics',
      name: `Draft Cosmetics ${crypto.randomUUID().slice(0, 8)}`,
      description: 'Test draft',
      naturalLanguageRequirement: 'I need cosmetics distributors in West Bengal.',
      targeting: baseTargeting(),
      status: 'draft',
      targetingSource: 'ai',
    })
    expect(created.status).toBe('draft')
    expect(created.currentTargetingVersionId).toBeTruthy()
    const versions = await campaignService.listTargetingVersions(created.id)
    expect(versions[0]?.source).toBe('ai')
    expect(versions[0]?.version).toBe(1)
    const activities = await campaignService.listActivities(created.id)
    expect(activities.some((a) => a.type === 'created')).toBe(true)
  })

  it('activates campaign and enforces business-scoped name uniqueness', async () => {
    await loginAs('demo@leadx.app')
    const name = `Unique Activate ${crypto.randomUUID().slice(0, 8)}`
    const draft = await campaignService.createCampaign({
      businessId: 'biz_cosmetics',
      name,
      naturalLanguageRequirement: 'Find distributors in West Bengal for cosmetics.',
      targeting: baseTargeting(),
      status: 'draft',
      targetingSource: 'manual',
    })
    const active = await campaignService.activateCampaign(draft.id)
    expect(active.status).toBe('active')

    await expect(
      campaignService.createCampaign({
        businessId: 'biz_cosmetics',
        name,
        naturalLanguageRequirement: 'Find distributors in West Bengal for cosmetics.',
        targeting: baseTargeting(),
        status: 'draft',
        targetingSource: 'manual',
      }),
    ).rejects.toMatchObject({ code: 'validation_failed' })
  })

  it('pause, resume, archive, restore', async () => {
    await loginAs('demo@leadx.app')
    // Seed has one active campaign on demo; use pause on it then resume
    const list = await campaignService.listCampaigns()
    const active = list.find((c) => c.status === 'active')
    expect(active).toBeTruthy()
    const paused = await campaignService.pauseCampaign(active!.id)
    expect(paused.status).toBe('paused')
    const resumed = await campaignService.resumeCampaign(active!.id)
    expect(resumed.status).toBe('active')

    const archived = await campaignService.archiveCampaign(active!.id)
    expect(archived.status).toBe('archived')
    const restored = await campaignService.restoreCampaign(active!.id)
    expect(restored.status).toBe('draft')
  })

  it('duplicates targeting without copying leads', async () => {
    await loginAs('demo@leadx.app')
    const source = await campaignService.getCampaign('camp_kolkata_buyers')
    const sourceLeads = seedData.leads.filter((l) => l.campaignId === source.id).length
    expect(sourceLeads).toBeGreaterThan(0)
    const copy = await campaignService.duplicateCampaign(source.id)
    expect(copy.id).not.toBe(source.id)
    expect(copy.status).toBe('draft')
    expect(copy.name).toContain('(Copy)')
    expect(copy.targeting.targetLeadTypes).toEqual(source.targeting.targetLeadTypes)
    expect(seedData.leads.filter((l) => l.campaignId === copy.id)).toHaveLength(0)
  })

  it('creates a new targeting version on edit', async () => {
    await loginAs('demo@leadx.app')
    const created = await campaignService.createCampaign({
      businessId: 'biz_cosmetics',
      name: `Versioned ${crypto.randomUUID().slice(0, 8)}`,
      naturalLanguageRequirement: 'Distributors in West Bengal',
      targeting: baseTargeting(),
      status: 'draft',
      targetingSource: 'manual',
    })
    const next = {
      ...created.targeting,
      states: [...created.targeting.states, 'Bihar'],
      locations: [...created.targeting.locations, 'Bihar'],
    }
    await campaignService.updateCampaign(created.id, {
      targeting: next,
      targetingSource: 'manual',
    })
    const versions = await campaignService.listTargetingVersions(created.id)
    expect(versions.length).toBe(2)
    expect(versions[0]?.version).toBe(2)
    expect(versions[0]?.targetingSnapshot.states).toContain('Bihar')
    // Old version retained
    expect(versions[1]?.version).toBe(1)
  })
})

describe('SECURITY + LIMITS', () => {
  it('hides other-tenant campaigns (404)', async () => {
    await loginAs('other@leadx.app')
    await expect(campaignService.getCampaign('camp_kolkata_buyers')).rejects.toMatchObject({
      code: 'not_found',
      status: 404,
    })
  })

  it('blocks sales executive from creating campaigns', async () => {
    await loginAs('sales@leadx.app')
    await expect(
      campaignService.createCampaign({
        businessId: 'biz_cosmetics',
        name: 'Should Fail',
        naturalLanguageRequirement: 'Need distributors in West Bengal now',
        targeting: baseTargeting(),
        status: 'draft',
        targetingSource: 'manual',
      }),
    ).rejects.toMatchObject({ code: 'forbidden' })
  })

  it('archived campaigns do not count toward active limit', async () => {
    await loginAs('demo@leadx.app')
    const sub = seedData.subscriptions.find((s) => s.tenantId === 'tenant_demo')!
    const previousPlan = sub.planId
    // Use a capped plan so limit is numeric (enterprise may be unlimited)
    sub.planId = 'growth'
    const before = await subscriptionLimitService.canCreateCampaign('tenant_demo')
    // Ensure at least one active exists from seed (may have been mutated by prior tests)
    const actives = seedData.campaigns.filter(
      (c) => c.tenantId === 'tenant_demo' && c.status === 'active',
    )
    for (const c of actives) {
      c.status = 'archived'
      c.archivedAt = new Date().toISOString()
    }
    const afterArchive = await subscriptionLimitService.canCreateCampaign('tenant_demo')
    expect(afterArchive.allowed).toBe(true)
    expect(afterArchive.current).toBe(0)
    // Restore limit awareness
    expect(before.limit).toBeTruthy()
    sub.planId = previousPlan
  })

  it('enforces active campaign limit server-side', async () => {
    await loginAs('demo@leadx.app')
    const sub = seedData.subscriptions.find((s) => s.tenantId === 'tenant_demo')
    expect(sub).toBeTruthy()
    const previousPlan = sub!.planId
    sub!.planId = 'trial'

    // Ensure one active campaign exists so trial limit (1) is saturated
    const candidate =
      seedData.campaigns.find((c) => c.tenantId === 'tenant_demo' && c.status !== 'archived') ??
      null
    expect(candidate).toBeTruthy()
    candidate!.status = 'active'
    candidate!.archivedAt = null

    // Keep only one active
    seedData.campaigns
      .filter((c) => c.tenantId === 'tenant_demo' && c.id !== candidate!.id)
      .forEach((c) => {
        if (c.status === 'active') c.status = 'paused'
      })

    const blocked = await subscriptionLimitService.canCreateCampaign('tenant_demo')
    expect(blocked.allowed).toBe(false)
    expect(blocked.reason).toContain('active campaign limit')

    await expect(
      campaignService.createCampaign({
        businessId: 'biz_cosmetics',
        name: `Over Limit ${crypto.randomUUID().slice(0, 8)}`,
        naturalLanguageRequirement: 'Need more distributors in West Bengal',
        targeting: baseTargeting(),
        status: 'active',
        targetingSource: 'manual',
      }),
    ).rejects.toMatchObject({ code: 'campaign_limit' })

    sub!.planId = previousPlan
  })
})
