import type {
  AiProviderHealthStats,
  AiUsageRecord,
  OwnerAiAnalytics,
  TenantAiUsageSummary,
} from '@/types'
import { seedData } from '@/data/seed'
import {
  delay,
  requireAuthContext,
  requirePermission,
} from '@/services/session/context'
import { qualificationAdminConfig } from '@/config/qualification'
import { AppError } from '@/lib/errors'

function ensure() {
  if (!seedData.aiUsageRecords) seedData.aiUsageRecords = []
  if (!seedData.aiProviderHealth) seedData.aiProviderHealth = []
  if (!seedData.aiModelConfigs) seedData.aiModelConfigs = []
}

export const aiUsageService = {
  record(input: Omit<AiUsageRecord, 'id' | 'createdAt'>): AiUsageRecord {
    ensure()
    const row: AiUsageRecord = {
      ...input,
      id: `aiu_${crypto.randomUUID()}`,
      createdAt: new Date().toISOString(),
    }
    seedData.aiUsageRecords.unshift(row)
    return row
  },

  trackProvider(input: {
    provider: string
    ok: boolean
    latencyMs: number
    rateLimited?: boolean
    estimatedCost?: number
    error?: string | null
  }): void {
    ensure()
    let row = seedData.aiProviderHealth.find((h) => h.provider === input.provider)
    const now = new Date().toISOString()
    if (!row) {
      row = {
        provider: input.provider,
        successCount: 0,
        failureCount: 0,
        rateLimitHits: 0,
        totalLatencyMs: 0,
        estimatedCost: 0,
        lastError: null,
        updatedAt: now,
      }
      seedData.aiProviderHealth.push(row)
    }
    if (input.ok) row.successCount += 1
    else row.failureCount += 1
    if (input.rateLimited) row.rateLimitHits += 1
    row.totalLatencyMs += input.latencyMs
    row.estimatedCost += input.estimatedCost ?? 0
    row.lastError = input.error ?? row.lastError
    row.updatedAt = now
  },

  async getTenantUsage(): Promise<TenantAiUsageSummary> {
    await delay(10)
    ensure()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'subscription.view')
    const now = new Date()
    const periodStart = new Date(now.getFullYear(), now.getMonth(), 1).toISOString()
    const periodEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0).toISOString()
    const used = seedData.aiUsageRecords.filter(
      (r) =>
        r.tenantId === ctx.tenant.id &&
        r.createdAt >= periodStart &&
        r.task === 'LEAD_QUALIFICATION',
    )
    const creditsUsed = used.reduce((s, r) => s + r.creditsUsed, 0)
    const limit = qualificationAdminConfig.defaultMonthlyAiLimit
    return {
      periodStart,
      periodEnd,
      qualificationsUsed: used.length,
      qualificationsLimit: limit,
      aiCreditsUsed: creditsUsed,
      aiCreditsRemaining: Math.max(0, limit - used.length),
      unlimited: false,
    }
  },

  async getOwnerAnalytics(): Promise<OwnerAiAnalytics> {
    await delay(15)
    ensure()
    const ctx = requireAuthContext()
    if (!ctx.user.isSuperAdmin) {
      throw new AppError('Forbidden', { code: 'forbidden', status: 403 })
    }
    const records = seedData.aiUsageRecords
    const jobs = seedData.aiQualificationJobs ?? []
    const byProviderMap = new Map<string, { requests: number; failures: number }>()
    const byModelMap = new Map<string, number>()
    for (const h of seedData.aiProviderHealth) {
      byProviderMap.set(h.provider, {
        requests: h.successCount + h.failureCount,
        failures: h.failureCount,
      })
    }
    for (const r of records) {
      byModelMap.set(r.model, (byModelMap.get(r.model) ?? 0) + 1)
    }
    return {
      totalJobs: jobs.length,
      totalRequests: records.length,
      successful: records.filter((r) => r.creditsUsed >= 0).length,
      failed: seedData.aiProviderHealth.reduce((s, h) => s + h.failureCount, 0),
      creditsConsumed: records.reduce((s, r) => s + r.creditsUsed, 0),
      estimatedCost: records.reduce((s, r) => s + r.estimatedCost, 0),
      byProvider: [...byProviderMap.entries()].map(([provider, v]) => ({
        provider,
        ...v,
      })),
      byModel: [...byModelMap.entries()].map(([model, requests]) => ({ model, requests })),
    }
  },

  listHealth(): AiProviderHealthStats[] {
    ensure()
    return [...seedData.aiProviderHealth]
  },

  ensureDefaultModels(): void {
    ensure()
    if (seedData.aiModelConfigs.length) return
    const now = new Date().toISOString()
    seedData.aiModelConfigs.push(
      {
        id: 'aim_mock_qual',
        provider: 'mock',
        modelName: qualificationAdminConfig.defaultModelLabel,
        purpose: 'LEAD_QUALIFICATION',
        active: true,
        maxTokens: 1200,
        temperature: 0.2,
        costPerUnit: 0,
        creditCost: qualificationAdminConfig.estimatedCreditsPerLead,
        configuration: {},
        hasSecret: false,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'aim_openai_qual',
        provider: 'openai',
        modelName: 'gpt-4o-mini',
        purpose: 'LEAD_QUALIFICATION',
        active: false,
        maxTokens: 1200,
        temperature: 0.2,
        costPerUnit: 0.002,
        creditCost: 1,
        configuration: {},
        hasSecret: false,
        createdAt: now,
        updatedAt: now,
      },
    )
  },
}
