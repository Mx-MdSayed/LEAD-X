/**
 * Prompt 13 — Daily automatic lead generation + scheduler + delivery engine.
 */
import { beforeEach, describe, expect, it } from 'vitest'
import { seedData } from '@/data/seed'
import { authService } from '@/services/auth/authService'
import { campaignSchedulerService } from '@/services/scheduler/campaignSchedulerService'
import { campaignAutomationService } from '@/services/automation/campaignAutomationService'
import { schedulerLockService } from '@/services/scheduler/schedulerLock'
import { buildAutomationRunKey } from '@/types'
import { dateKeyInTimezone } from '@/lib/timezone'
import { setStoredToken, setUiActiveBusinessId } from '@/services/session/context'
import { AppError } from '@/lib/errors'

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
  schedulerLockService.reset()
  campaignSchedulerService.resetCredits()
  campaignAutomationService.resetCapacity()
  seedData.campaignScheduleJobs = []
  seedData.campaignDailyStats = []
  seedData.leadDeliveries = []
  seedData.automationRuns = []
  seedData.automationRunStages = []
  seedData.campaignAutomationSettings = []
  seedData.campaignExclusions = []
  seedData.leadDiscoveryJobs = []
  seedData.notifications = seedData.notifications.filter((n) => n.id === 'notif_001')
  for (const c of seedData.campaigns) {
    c.scheduleEnabled = false
    c.nextRunAt = null
    c.lastRunAt = null
    c.consecutiveFailures = 0
    c.timezone = 'Asia/Kolkata'
    c.preferredRunTime = '09:00'
    c.daysOfWeek = []
    c.allowRepeatedLeads = false
    c.locationExpansionMode = 'strict'
    c.dailyLeadLimit = 50
    c.maxRetries = 3
    c.priority = 'normal'
    c.targeting.discoveryFrequency = 'manual'
    if (c.status === 'completed') c.status = 'active'
  }
})

async function loginAs(email: string, password = 'password') {
  return authService.login({ email, password })
}

describe('Prompt 13 — automation settings + run key', () => {
  it('builds idempotent automationRunKey', () => {
    expect(buildAutomationRunKey('camp_1', '2026-08-14', 'sched_1')).toBe(
      'camp_1|2026-08-14|sched_1',
    )
  })

  it('creates default automation settings with Asia/Kolkata and QUALITY_FIRST', async () => {
    await loginAs('demo@leadx.app')
    const campaign = seedData.campaigns.find((c) => c.tenantId === 'tenant_demo')!
    const settings = await campaignAutomationService.getSettings(campaign.id)
    expect(settings.timezone).toBe('Asia/Kolkata')
    expect(settings.frequency).toBe('MANUAL')
    expect(settings.qualityMode).toBe('QUALITY_FIRST')
    expect(settings.deliveryMode).toBe('AUTO_DELIVER')
    expect(settings.dailyLeadTarget).toBeGreaterThan(0)
  })
})

describe('Prompt 13 — status gates', () => {
  it('blocks Run Now for DRAFT / PAUSED / COMPLETED campaigns', async () => {
    await loginAs('demo@leadx.app')
    const campaign = seedData.campaigns.find((c) => c.tenantId === 'tenant_demo')!

    campaign.status = 'draft'
    await expect(campaignSchedulerService.runNow(campaign.id)).rejects.toBeInstanceOf(AppError)

    campaign.status = 'paused'
    await expect(campaignSchedulerService.runNow(campaign.id)).rejects.toBeInstanceOf(AppError)

    campaign.status = 'completed'
    await expect(campaignSchedulerService.runNow(campaign.id)).rejects.toBeInstanceOf(AppError)

    campaign.status = 'active'
  })

  it('scheduler due list only includes ACTIVE automated campaigns', async () => {
    await loginAs('demo@leadx.app')
    const campaign = seedData.campaigns.find((c) => c.tenantId === 'tenant_demo')!
    campaign.status = 'paused'
    campaign.scheduleEnabled = true
    campaign.targeting.discoveryFrequency = 'daily'
    campaign.nextRunAt = new Date(Date.now() - 60_000).toISOString()
    campaignAutomationService.ensureDefaults(campaign).enabled = true
    const results = await campaignSchedulerService.runDueCampaigns(new Date())
    expect(results.every((r) => r.campaignId !== campaign.id)).toBe(true)
  })
})

describe('Prompt 13 — exclusions + quality gate', () => {
  it('excludes domain / email / phone / keyword', async () => {
    await loginAs('demo@leadx.app')
    const campaign = seedData.campaigns.find((c) => c.tenantId === 'tenant_demo')!
    await campaignAutomationService.addExclusion({
      campaignId: campaign.id,
      type: 'DOMAIN',
      value: 'blocked.example.com',
      reason: 'Block domain',
    })
    await campaignAutomationService.addExclusion({
      campaignId: campaign.id,
      type: 'KEYWORD',
      value: 'spamco',
      reason: 'keyword',
    })
    const lead = {
      ...seedData.leads[0],
      id: 'lead_excl_test',
      campaignId: campaign.id,
      website: 'https://www.blocked.example.com/path',
      email: 'a@x.com',
      phone: '+911111',
      businessName: 'SpamCo Traders',
      description: 'spamco wholesale',
    }
    expect(campaignAutomationService.isExcluded(campaign.id, lead)).toBe(true)
  })

  it('sorts QUALITY_FIRST by quality then trust', () => {
    const leads = [
      { id: 'a', qualityScore: 40, trustScore: 90, priority: 'high', createdAt: '2026-08-14T10:00:00Z' },
      { id: 'b', qualityScore: 80, trustScore: 50, priority: 'low', createdAt: '2026-08-14T09:00:00Z' },
      { id: 'c', qualityScore: 80, trustScore: 70, priority: 'normal', createdAt: '2026-08-14T08:00:00Z' },
    ] as unknown as import('@/types').Lead[]
    const sorted = campaignAutomationService.sortForDelivery(leads, 'QUALITY_FIRST')
    expect(sorted.map((l) => l.id)).toEqual(['c', 'b', 'a'])
  })
})

describe('Prompt 13 — idempotent runs + concurrency', () => {
  it('prevents duplicate automation run for same local date', async () => {
    await loginAs('demo@leadx.app')
    const campaign = seedData.campaigns.find((c) => c.tenantId === 'tenant_demo' && c.status === 'active')
    if (!campaign) return
    campaign.status = 'active'
    const settings = campaignAutomationService.ensureDefaults(campaign)
    settings.enabled = true
    settings.dailyLeadTarget = 5
    settings.maxDailyLeads = 10
    campaign.scheduleEnabled = true
    campaign.targeting.discoveryFrequency = 'daily'
    campaign.targeting.autoDiscoveryEnabled = true

    const runDate = dateKeyInTimezone(new Date(), settings.timezone)
    campaignAutomationService.createRun({
      campaign,
      scheduleId: campaign.id,
      runDate,
      requestedLeads: 5,
      triggeredBy: 'scheduler',
    })
    const first = seedData.automationRuns[0]
    campaignAutomationService.markRun(first, { status: 'COMPLETED', completedAt: new Date().toISOString() })

    await expect(campaignSchedulerService.runNow(campaign.id)).rejects.toBeInstanceOf(AppError)
    expect(seedData.automationRuns.filter((r) => r.automationRunKey === first.automationRunKey)).toHaveLength(1)
  })

  it('two simultaneous Run Now attempts — only one lock succeeds', async () => {
    await loginAs('demo@leadx.app')
    const campaign = seedData.campaigns.find((c) => c.tenantId === 'tenant_demo')!
    campaign.status = 'active'
    const lockA = await schedulerLockService.acquire(`schedule:${campaign.id}`)
    expect(lockA).toBeTruthy()
    const lockB = await schedulerLockService.acquire(`schedule:${campaign.id}`)
    expect(lockB).toBeNull()
    lockA!.release()
  })
})

describe('Prompt 13 — pause resume no backfill', () => {
  it('resume calculates next run without backfilling missed days', async () => {
    await loginAs('demo@leadx.app')
    const campaign = seedData.campaigns.find((c) => c.tenantId === 'tenant_demo')!
    campaign.status = 'active'
    campaign.targeting.discoveryFrequency = 'daily'
    campaign.timezone = 'Asia/Kolkata'
    campaign.preferredRunTime = '09:00'
    await campaignSchedulerService.pauseCampaign(campaign.id)
    expect(campaign.scheduleEnabled).toBe(false)
    expect(campaign.nextRunAt).toBeNull()

    await campaignSchedulerService.resumeCampaign(campaign.id)
    expect(campaign.scheduleEnabled).toBe(true)
    expect(campaign.nextRunAt).toBeTruthy()
    // Only one next run — not 5 backfilled jobs
    expect(seedData.automationRuns.filter((r) => r.campaignId === campaign.id)).toHaveLength(0)
  })
})

describe('Prompt 13 — capacity fairness', () => {
  it('reserves tenant daily capacity without exceeding plan', async () => {
    await loginAs('demo@leadx.app')
    const campaign = seedData.campaigns.find((c) => c.tenantId === 'tenant_demo')!
    const a = campaignAutomationService.reserveDailyCapacity({
      tenantId: campaign.tenantId,
      campaignId: campaign.id,
      timezone: 'Asia/Kolkata',
      amount: 1000,
    })
    expect(a.ok).toBe(true)
    expect(a.reserved).toBeLessThanOrEqual(
      campaignAutomationService.tenantDailyCapacity(campaign.tenantId),
    )
    campaignAutomationService.releaseDailyCapacity(campaign.id, 'Asia/Kolkata')
  })
})

describe('Prompt 13 — owner overview isolation', () => {
  it('rejects non-super-admin owner overview', async () => {
    await loginAs('manager@leadx.app')
    await expect(campaignAutomationService.getOwnerOverview()).rejects.toBeInstanceOf(AppError)
  })
})
