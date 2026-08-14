import type { PlatformDiscoveryMetrics, ProviderHealthMetrics } from '@/types/discovery'
import { seedData } from '@/data/seed'
import { AppError } from '@/lib/errors'
import {
  delay,
  requireAuthContext,
} from '@/services/session/context'

function ensure() {
  if (!seedData.providerHealthEvents) seedData.providerHealthEvents = []
  if (!seedData.discoveryRejections) seedData.discoveryRejections = []
}

/**
 * Discovery analytics — tenant campaign breakdown + platform owner metrics.
 */
export const discoveryAnalyticsService = {
  async getCampaignDiscoveryStats(campaignId: string) {
    await delay(10)
    const ctx = requireAuthContext()
    const campaign = seedData.campaigns.find((c) => c.id === campaignId)
    if (!campaign || campaign.tenantId !== ctx.tenant.id) {
      throw new AppError('Campaign not found', { code: 'not_found', status: 404 })
    }
    const jobs = seedData.leadDiscoveryJobs.filter(
      (j) => j.tenantId === ctx.tenant.id && j.campaignId === campaignId,
    )
    const leads = seedData.leads.filter(
      (l) => l.tenantId === ctx.tenant.id && l.campaignId === campaignId,
    )
    const byProvider = new Map<string, number>()
    for (const l of leads) {
      const p = l.sourceProvider || 'unknown'
      byProvider.set(p, (byProvider.get(p) ?? 0) + 1)
    }
    const rejections = (seedData.discoveryRejections ?? []).filter(
      (r) => r.campaignId === campaignId,
    )
    return {
      providerRequests: jobs.length,
      recordsFound: jobs.reduce((s, j) => s + j.totalFetched, 0),
      newLeads: jobs.reduce((s, j) => s + j.totalNewLeads, 0),
      duplicates: jobs.reduce((s, j) => s + j.totalDuplicates, 0),
      rejected: rejections.length,
      verified: leads.filter(
        (l) =>
          l.verificationStatus === 'verified' || l.verificationStatus === 'partially_verified',
      ).length,
      qualified: leads.filter(
        (l) => (l as { qualificationStatus?: string }).qualificationStatus === 'qualified',
      ).length,
      providerBreakdown: [...byProvider.entries()].map(([provider, records]) => ({
        provider,
        records,
      })),
    }
  },

  getProviderHealth(): ProviderHealthMetrics[] {
    ensure()
    const map = new Map<
      string,
      { ok: number; fail: number; latency: number; rate: number; lastOk: string | null }
    >()
    for (const ev of seedData.providerHealthEvents) {
      const row = map.get(ev.provider) ?? {
        ok: 0,
        fail: 0,
        latency: 0,
        rate: 0,
        lastOk: null,
      }
      if (ev.ok) {
        row.ok += 1
        row.lastOk = ev.at
      } else row.fail += 1
      row.latency += ev.latencyMs
      if (ev.rateLimited) row.rate += 1
      map.set(ev.provider, row)
    }
    return [...map.entries()].map(([provider, v]) => {
      const total = v.ok + v.fail
      return {
        provider,
        successRate: total ? v.ok / total : 0,
        failureRate: total ? v.fail / total : 0,
        averageLatencyMs: total ? Math.round(v.latency / total) : 0,
        rateLimitHits: v.rate,
        lastSuccessfulRequestAt: v.lastOk,
        totalRequests: total,
      }
    })
  },

  async getPlatformMetrics(): Promise<PlatformDiscoveryMetrics> {
    await delay(15)
    const ctx = requireAuthContext()
    if (!ctx.user.isSuperAdmin) {
      throw new AppError('Forbidden', { code: 'forbidden', status: 403 })
    }
    ensure()
    const jobs = seedData.leadDiscoveryJobs
    const successfulJobs = jobs.filter((j) => j.status === 'completed' || j.status === 'partial').length
    const failedJobs = jobs.filter((j) => j.status === 'failed').length
    const providerUsageMap = new Map<string, { requests: number; records: number }>()
    for (const j of jobs) {
      const row = providerUsageMap.get(j.provider) ?? { requests: 0, records: 0 }
      row.requests += 1
      row.records += j.totalFetched
      providerUsageMap.set(j.provider, row)
    }
    return {
      totalJobs: jobs.length,
      successfulJobs,
      failedJobs,
      leadsFound: jobs.reduce((s, j) => s + j.totalFetched, 0),
      newLeads: jobs.reduce((s, j) => s + j.totalNewLeads, 0),
      duplicates: jobs.reduce((s, j) => s + j.totalDuplicates, 0),
      rejected: (seedData.discoveryRejections ?? []).length,
      providerUsage: [...providerUsageMap.entries()].map(([provider, v]) => ({
        provider,
        ...v,
      })),
      providerHealth: this.getProviderHealth(),
    }
  },
}
