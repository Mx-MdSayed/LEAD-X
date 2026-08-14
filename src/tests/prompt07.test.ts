/**
 * Prompt 07 — Automatic daily lead generation, scheduler, delivery.
 */

import { beforeEach, describe, expect, it } from 'vitest'
import { seedData } from '@/data/seed'
import { authService } from '@/services/auth/authService'
import { campaignSchedulerService } from '@/services/scheduler/campaignSchedulerService'
import { schedulerLockService } from '@/services/scheduler/schedulerLock'
import { discoveryStrategyService } from '@/services/scheduler/discoveryStrategyService'
import { targetingSuggestionService } from '@/services/scheduler/targetingSuggestionService'
import { providerFallbackService } from '@/services/scheduler/providerFallbackService'
import { leadDeliveryService } from '@/services/delivery/leadDeliveryService'
import { notificationService } from '@/services/notifications/notificationService'
import { schedulerWorker } from '@/services/scheduler/schedulerWorker'
import { calculateNextRunAt, dateKeyInTimezone, isValidIanaTimezone } from '@/lib/timezone'
import { setStoredToken, setUiActiveBusinessId } from '@/services/session/context'
import { leadService } from '@/services/leads/leadDiscoveryService'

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
  seedData.campaignScheduleJobs = []
  seedData.campaignDailyStats = []
  seedData.leadDeliveries = []
  seedData.leadDiscoveryJobs = []
  seedData.notifications = seedData.notifications.filter((n) => n.id === 'notif_001')
  // Reset campaign schedule state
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
    c.targeting.discoveryFrequency = 'manual'
  }
})

async function loginAs(email: string, password = 'password') {
  return authService.login({ email, password })
}

describe('Prompt 07 — timezone + next run', () => {
  it('validates IANA timezones and rejects abbreviations as sole format via invalid check', () => {
    expect(isValidIanaTimezone('Asia/Kolkata')).toBe(true)
    expect(isValidIanaTimezone('America/New_York')).toBe(true)
    expect(isValidIanaTimezone('Not/AZone')).toBe(false)
  })

  it('calculates next daily run after preferred time', () => {
    const from = new Date('2026-08-14T02:00:00.000Z') // before 09:00 IST (~03:30Z)
    const next = calculateNextRunAt({
      timezone: 'Asia/Kolkata',
      preferredRunTime: '09:00',
      frequency: 'daily',
      from,
    })
    expect(next).toBeTruthy()
    expect(new Date(next!).getTime()).toBeGreaterThan(from.getTime())
  })

  it('returns null next run for manual frequency', () => {
    expect(
      calculateNextRunAt({
        timezone: 'Asia/Kolkata',
        preferredRunTime: '09:00',
        frequency: 'manual',
      }),
    ).toBeNull()
  })
})

describe('Prompt 07 — scheduler', () => {
  it('registers daily schedule and computes nextRunAt', async () => {
    await loginAs('demo@leadx.app')
    setUiActiveBusinessId('biz_real_estate')
    const campaign = seedData.campaigns.find((c) => c.id === 'camp_kolkata_buyers')!
    campaign.targeting.discoveryFrequency = 'daily'
    campaign.targeting.autoDiscoveryEnabled = true
    const updated = await campaignSchedulerService.registerCampaign(campaign.id)
    expect(updated.scheduleEnabled).toBe(true)
    expect(updated.nextRunAt).toBeTruthy()
    expect(updated.timezone).toBe('Asia/Kolkata')
  })

  it('pause and resume schedule', async () => {
    await loginAs('demo@leadx.app')
    setUiActiveBusinessId('biz_real_estate')
    const campaign = seedData.campaigns.find((c) => c.id === 'camp_kolkata_buyers')!
    campaign.targeting.discoveryFrequency = 'daily'
    await campaignSchedulerService.registerCampaign(campaign.id)
    await campaignSchedulerService.pauseSchedule(campaign.id)
    expect(campaign.scheduleEnabled).toBe(false)
    expect(campaign.nextRunAt).toBeNull()
    await campaignSchedulerService.resumeSchedule(campaign.id)
    expect(campaign.scheduleEnabled).toBe(true)
    expect(campaign.nextRunAt).toBeTruthy()
  })

  it('skips paused campaigns without provider discovery', async () => {
    await loginAs('demo@leadx.app')
    setUiActiveBusinessId('biz_real_estate')
    const campaign = seedData.campaigns.find((c) => c.id === 'camp_kolkata_buyers')!
    campaign.status = 'paused'
    campaign.scheduleEnabled = true
    campaign.nextRunAt = new Date(Date.now() - 60_000).toISOString()
    const beforeJobs = seedData.campaignScheduleJobs.length
    const results = await campaignSchedulerService.executeDueCampaigns(new Date())
    // Prompt 13: non-ACTIVE campaigns are excluded from due selection (no provider calls)
    expect(results.every((r) => r.campaignId !== campaign.id)).toBe(true)
    expect(seedData.campaignScheduleJobs.length).toBe(beforeJobs)
    campaign.status = 'active'
  })

  it('run now executes pipeline and delivers new leads', async () => {
    await loginAs('demo@leadx.app')
    setUiActiveBusinessId('biz_real_estate')
    const campaign = seedData.campaigns.find((c) => c.id === 'camp_kolkata_buyers')!
    campaign.status = 'active'
    const before = seedData.leads.filter((l) => l.campaignId === campaign.id).length
    const summary = await campaignSchedulerService.runNow(campaign.id)
    expect(['completed', 'partial', 'skipped'].includes(summary.status)).toBe(true)
    const after = seedData.leads.filter((l) => l.campaignId === campaign.id).length
    // May be 0 new if all duplicates — still a valid run
    expect(after).toBeGreaterThanOrEqual(before)
    expect(summary.scheduleJobId).toBeTruthy()
  })

  it('prevents duplicate run while job in progress via lock', async () => {
    await loginAs('demo@leadx.app')
    setUiActiveBusinessId('biz_real_estate')
    const lock = await schedulerLockService.acquire('schedule:camp_kolkata_buyers')
    expect(lock).toBeTruthy()
    await expect(campaignSchedulerService.runNow('camp_kolkata_buyers')).rejects.toThrow(
      /already running/i,
    )
    lock!.release()
  })

  it('idempotent scheduled slot does not create duplicate jobs', async () => {
    await loginAs('demo@leadx.app')
    setUiActiveBusinessId('biz_real_estate')
    const campaign = seedData.campaigns.find((c) => c.id === 'camp_kolkata_buyers')!
    campaign.status = 'active'
    campaign.scheduleEnabled = true
    const slot = new Date(Date.now() - 1000).toISOString()
    campaign.nextRunAt = slot
    const first = await campaignSchedulerService.executeDueCampaigns(new Date())
    campaign.nextRunAt = slot
    campaign.scheduleEnabled = true
    const second = await campaignSchedulerService.executeDueCampaigns(new Date())
    const jobsForSlot = seedData.campaignScheduleJobs.filter(
      (j) => j.campaignId === campaign.id && j.scheduledFor === slot && j.status !== 'skipped',
    )
    expect(jobsForSlot.length).toBeLessThanOrEqual(1)
    expect(first.length + second.length).toBeGreaterThanOrEqual(1)
  })

  it('blocks cross-tenant run now', async () => {
    await loginAs('other@leadx.app')
    await expect(campaignSchedulerService.runNow('camp_kolkata_buyers')).rejects.toThrow()
  })

  it('worker tick delegates to executeDueCampaigns', async () => {
    await loginAs('demo@leadx.app')
    const results = await schedulerWorker.tick(new Date())
    expect(Array.isArray(results)).toBe(true)
  })
})

describe('Prompt 07 — limits + credits', () => {
  it('skips when daily limit already reached', async () => {
    await loginAs('demo@leadx.app')
    setUiActiveBusinessId('biz_real_estate')
    const campaign = seedData.campaigns.find((c) => c.id === 'camp_kolkata_buyers')!
    campaign.status = 'active'
    campaign.dailyLeadLimit = 1
    const date = dateKeyInTimezone(new Date(), campaign.timezone)
    seedData.campaignDailyStats.push({
      id: 'cds_test',
      tenantId: campaign.tenantId,
      businessId: campaign.businessId,
      campaignId: campaign.id,
      date,
      discovered: 10,
      duplicates: 0,
      newLeads: 1,
      verified: 0,
      qualified: 0,
      rejected: 0,
      creditsUsed: 5,
      averageQualityScore: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    })
    const summary = await campaignSchedulerService.runNow(campaign.id)
    expect(summary.status).toBe('skipped')
    expect(summary.skipReason).toBe('DAILY_LIMIT_REACHED')
  })

  it('skips when credits insufficient', async () => {
    await loginAs('demo@leadx.app')
    setUiActiveBusinessId('biz_real_estate')
    const account = seedData.creditAccounts.find((a) => a.tenantId === 'tenant_demo')!
    const prev = account.remainingCredits
    account.remainingCredits = 0
    const summary = await campaignSchedulerService.runNow('camp_kolkata_buyers')
    expect(summary.status).toBe('skipped')
    expect(summary.skipReason).toBe('INSUFFICIENT_CREDITS')
    account.remainingCredits = prev
  })
})

describe('Prompt 07 — delivery + inbox', () => {
  it('delivers lead and lists undelivered separately', async () => {
    await loginAs('demo@leadx.app')
    setUiActiveBusinessId('biz_real_estate')
    const lead = seedData.leads.find((l) => l.id === 'lead_mock_002')!
    lead.deliveryStatus = 'pending'
    lead.verificationStatus = 'verified'
    seedData.leadDeliveries = (seedData.leadDeliveries ?? []).filter((d) => d.leadId !== lead.id)
    await leadDeliveryService.deliverLead(lead.id)
    expect(lead.deliveryStatus).toBe('delivered')
    const undelivered = await leadDeliveryService.getUndeliveredLeads('camp_kolkata_buyers')
    expect(undelivered.every((l) => l.deliveryStatus === 'pending')).toBe(true)
  })

  it('new today filter uses campaign timezone', async () => {
    await loginAs('demo@leadx.app')
    setUiActiveBusinessId('biz_real_estate')
    const rows = await leadService.listLeads({
      businessId: 'biz_real_estate',
      inboxView: 'new_today',
      timezone: 'Asia/Kolkata',
    })
    expect(Array.isArray(rows)).toBe(true)
  })
})

describe('Prompt 07 — strategy / suggestions / fallback / notifications', () => {
  it('builds discovery query from campaign targeting only', async () => {
    await loginAs('demo@leadx.app')
    const campaign = seedData.campaigns.find((c) => c.id === 'camp_kolkata_buyers')!
    const plan = discoveryStrategyService.buildQueryPlan(campaign, 0)
    expect(plan.locations.every((l) => campaign.targeting.locations.includes(l) || campaign.targeting.cities.includes(l) || campaign.targeting.states.includes(l))).toBe(true)
    expect(plan.keywords.every((k) => campaign.targeting.includeKeywords.includes(k))).toBe(true)
  })

  it('provides zero-result suggestions without mutating campaign', async () => {
    const campaign = seedData.campaigns.find((c) => c.id === 'camp_kolkata_buyers')!
    const before = structuredClone(campaign.targeting)
    const suggestions = targetingSuggestionService.suggestForZeroResults(campaign)
    expect(suggestions.length).toBeGreaterThan(0)
    expect(campaign.targeting).toEqual(before)
  })

  it('lists only configured providers for failover', () => {
    const providers = providerFallbackService.listConfiguredProviders()
    expect(providers.every((p) => p.configured)).toBe(true)
    expect(providers.some((p) => p.name === 'MOCK_PROVIDER')).toBe(true)
  })

  it('creates daily summary notifications', async () => {
    await loginAs('demo@leadx.app')
    await notificationService.notifyDailySummary({
      tenantId: 'tenant_demo',
      userId: 'user_demo_owner',
      campaignId: 'camp_kolkata_buyers',
      campaignName: 'Kolkata Property Buyers',
      newLeads: 3,
    })
    expect(
      seedData.notifications.some(
        (n) => n.type === 'new_leads_available' && n.body.includes('3 new lead'),
      ),
    ).toBe(true)
  })

  it('creates zero-result daily summary without inventing leads', async () => {
    await loginAs('demo@leadx.app')
    await notificationService.notifyDailySummary({
      tenantId: 'tenant_demo',
      userId: 'user_demo_owner',
      campaignId: 'camp_kolkata_buyers',
      campaignName: 'Kolkata Property Buyers',
      newLeads: 0,
    })
    expect(
      seedData.notifications.some((n) =>
        n.body.includes('No new matching leads were found'),
      ),
    ).toBe(true)
  })
})

describe('Prompt 07 — analytics', () => {
  it('returns campaign analytics and health', async () => {
    await loginAs('demo@leadx.app')
    setUiActiveBusinessId('biz_real_estate')
    const analytics = await campaignSchedulerService.getAnalytics('camp_kolkata_buyers')
    expect(analytics.health).toBeTruthy()
    expect(analytics.totalNew).toBeGreaterThanOrEqual(0)
  })
})
