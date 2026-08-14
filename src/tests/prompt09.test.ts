/**
 * Prompt 09 — Multi-tenant + multi-business + multi-campaign management.
 */

import { beforeEach, describe, expect, it } from 'vitest'
import { seedData } from '@/data/seed'
import { authService } from '@/services/auth/authService'
import { businessService } from '@/services/business/businessService'
import { campaignService } from '@/services/campaigns/campaignService'
import { leadCampaignService } from '@/services/leads/leadCampaignService'
import { analyticsService } from '@/services/analytics/analyticsService'
import { permissionService } from '@/services/permissions/permissionService'
import { campaignSchedulerService } from '@/services/scheduler/campaignSchedulerService'
import { setStoredToken, setUiActiveBusinessId } from '@/services/session/context'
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
})

async function loginAs(email: string, password = 'password') {
  return authService.login({ email, password })
}

describe('Prompt 09 — tenant isolation', () => {
  it('blocks Tenant A from accessing Tenant B business', async () => {
    await loginAs('demo@leadx.app')
    await expect(businessService.getBusiness('biz_other_secret')).rejects.toMatchObject({
      code: 'not_found',
    })
  })

  it('blocks cross-tenant business switch', async () => {
    await loginAs('demo@leadx.app')
    await expect(businessService.setActiveBusiness('biz_other_secret')).rejects.toMatchObject({
      code: 'not_found',
    })
  })
})

describe('Prompt 09 — multi-business', () => {
  it('lists multiple businesses for demo tenant', async () => {
    await loginAs('demo@leadx.app')
    const rows = await businessService.listBusinesses()
    expect(rows.length).toBeGreaterThanOrEqual(3)
    expect(rows.every((b) => b.tenantId === 'tenant_demo')).toBe(true)
    expect(rows[0]?.slug).toBeTruthy()
  })

  it('enforces business plan limit server-side', async () => {
    await loginAs('other@leadx.app')
    // starter allows 1; already has biz_other_secret
    await expect(
      businessService.createBusiness({
        name: 'Extra Biz',
        businessType: 'AGENCY',
        industry: 'Marketing',
        country: 'India',
      }),
    ).rejects.toThrow(/business limit/i)
  })

  it('pauses business and skips scheduler', async () => {
    await loginAs('demo@leadx.app')
    const campaign = seedData.campaigns.find(
      (c) => c.tenantId === 'tenant_demo' && c.businessId === 'biz_cosmetics',
    )
    expect(campaign).toBeTruthy()
    const previousStatus = campaign!.status
    await businessService.pauseBusiness(campaign!.businessId)
    const biz = seedData.businesses.find((b) => b.id === campaign!.businessId)!
    expect(biz.status).toBe('paused')

    // Campaign may have been auto-paused; re-activate to exercise business gate
    campaign!.status = 'active'
    campaign!.scheduleEnabled = true
    const summary = await campaignSchedulerService.runNow(campaign!.id)
    expect(summary.skipReason).toBe('BUSINESS_INACTIVE')
    expect(summary.status).toBe('skipped')

    await businessService.resumeBusiness(campaign!.businessId)
    campaign!.status = previousStatus
  })

  it('archives business without deleting history', async () => {
    await loginAs('demo@leadx.app')
    // Use IT business which may have fewer campaigns
    const beforeLeads = seedData.leads.filter((l) => l.businessId === 'biz_it').length
    await businessService.archiveBusiness('biz_it')
    const biz = seedData.businesses.find((b) => b.id === 'biz_it')!
    expect(biz.status).toBe('archived')
    expect(seedData.leads.filter((l) => l.businessId === 'biz_it').length).toBe(beforeLeads)
    // restore for other tests
    await businessService.restoreBusiness('biz_it')
  })
})

describe('Prompt 09 — lead_campaigns', () => {
  it('links lead to campaign within same business only', async () => {
    await loginAs('demo@leadx.app')
    const lead = seedData.leads.find((l) => l.tenantId === 'tenant_demo')!
    const sameBizCampaign = seedData.campaigns.find(
      (c) => c.businessId === lead.businessId && c.tenantId === 'tenant_demo',
    )!
    const otherBizCampaign = seedData.campaigns.find(
      (c) => c.businessId !== lead.businessId && c.tenantId === 'tenant_demo',
    )

    const link = await leadCampaignService.linkLeadToCampaign({
      leadId: lead.id,
      campaignId: sameBizCampaign.id,
      qualityScore: 88,
      qualificationStatus: 'qualified',
    })
    expect(link.qualityScore).toBe(88)

    if (otherBizCampaign) {
      await expect(
        leadCampaignService.linkLeadToCampaign({
          leadId: lead.id,
          campaignId: otherBizCampaign.id,
        }),
      ).rejects.toThrow(/cross-business/i)
    }
  })

  it('supports campaign-specific quality scores', async () => {
    await loginAs('demo@leadx.app')
    const lead = seedData.leads.find((l) => l.tenantId === 'tenant_demo')!
    const campaigns = seedData.campaigns.filter((c) => c.businessId === lead.businessId)
    if (campaigns.length < 1) return
    await leadCampaignService.linkLeadToCampaign({
      leadId: lead.id,
      campaignId: campaigns[0]!.id,
      qualityScore: 92,
    })
    const matches = await leadCampaignService.listForLead(lead.id)
    expect(matches.some((m) => m.qualityScore === 92)).toBe(true)
  })
})

describe('Prompt 09 — analytics + permissions', () => {
  it('aggregates tenant dashboard and business filter', async () => {
    await loginAs('demo@leadx.app')
    const all = await analyticsService.getTenantDashboard(null)
    expect(all.businesses).toBeGreaterThanOrEqual(2)
    const one = await analyticsService.getTenantDashboard('biz_real_estate')
    expect(one.scope).toBe('business')
    expect(one.businessId).toBe('biz_real_estate')
    expect(one.totalLeads).toBeLessThanOrEqual(all.totalLeads)
  })

  it('permissionService denies foreign business', async () => {
    await loginAs('demo@leadx.app')
    expect(permissionService.canAccessBusiness('biz_real_estate')).toBe(true)
    expect(permissionService.canAccessBusiness('biz_other_secret')).toBe(false)
  })
})

describe('Prompt 09 — campaign isolation', () => {
  it('campaign create requires tenant business ownership', async () => {
    await loginAs('demo@leadx.app')
    await expect(
      campaignService.createCampaign({
        businessId: 'biz_other_secret',
        name: 'Leak Attempt',
        naturalLanguageRequirement: 'Should fail isolation check',
        targeting: emptyTargeting(),
        status: 'draft',
        targetingSource: 'manual',
      }),
    ).rejects.toMatchObject({ code: 'not_found' })
  })
})
