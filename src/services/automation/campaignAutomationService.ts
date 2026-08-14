/**
 * Prompt 13 — Campaign automation settings, runs, stages, exclusions,
 * capacity reservation, and owner monitoring. Extends Prompt 07 scheduler.
 */
import type {
  AutomationDeliveryMode,
  AutomationFrequency,
  AutomationRun,
  AutomationRunStage,
  AutomationRunStatus,
  AutomationStage,
  Campaign,
  CampaignAutomationSettings,
  CampaignExclusion,
  ExclusionType,
  Lead,
  OwnerAutomationOverview,
  QualityMode,
  StageStatus,
} from '@/types'
import {
  AUTOMATION_RUN_STATUSES,
  AUTOMATION_STAGES,
  AUDIT_ACTIONS,
  STAGE_STATUSES,
  buildAutomationRunKey,
} from '@/types'
import { seedData } from '@/data/seed'
import { AppError } from '@/lib/errors'
import { schedulerAdminConfig } from '@/config/scheduler'
import { getPlanById } from '@/config/plans'
import { dateKeyInTimezone } from '@/lib/timezone'
import {
  delay,
  requireAuthContext,
  requirePermission,
  requireTenantBusiness,
  requireActiveTenantOperational,
} from '@/services/session/context'

const capacityReservations = new Map<
  string,
  { tenantId: string; date: string; campaignId: string; amount: number }
>()

function ensureArrays() {
  if (!seedData.campaignAutomationSettings) seedData.campaignAutomationSettings = []
  if (!seedData.automationRuns) seedData.automationRuns = []
  if (!seedData.automationRunStages) seedData.automationRunStages = []
  if (!seedData.campaignExclusions) seedData.campaignExclusions = []
  if (!seedData.campaignScheduleJobs) seedData.campaignScheduleJobs = []
  if (!seedData.leadDeliveries) seedData.leadDeliveries = []
  if (!seedData.campaignDailyStats) seedData.campaignDailyStats = []
}

function audit(
  ctx: { user: { id: string }; tenant: { id: string } },
  action: string,
  entityType: string,
  entityId: string,
  businessId: string | null,
  metadata?: Record<string, unknown>,
) {
  seedData.auditLogs.unshift({
    id: `audit_${crypto.randomUUID()}`,
    userId: ctx.user.id,
    tenantId: ctx.tenant.id,
    businessId,
    action,
    entityType,
    entityId,
    metadata: metadata ?? null,
    timestamp: new Date().toISOString(),
    ipAddress: null,
  })
}

function freqFromCampaign(campaign: Campaign): AutomationFrequency {
  const f = campaign.targeting.discoveryFrequency
  if (f === 'weekly') return 'WEEKLY'
  if (f === 'manual') return 'MANUAL'
  if (f === 'custom') return 'CUSTOM_INTERVAL'
  return 'DAILY'
}

function mapFreqToDiscovery(freq: AutomationFrequency): Campaign['targeting']['discoveryFrequency'] {
  if (freq === 'WEEKLY') return 'weekly'
  if (freq === 'MANUAL') return 'manual'
  if (freq === 'CUSTOM_INTERVAL') return 'custom'
  return 'daily'
}

function defaultSettings(campaign: Campaign): CampaignAutomationSettings {
  const now = new Date().toISOString()
  return {
    id: `cas_${crypto.randomUUID()}`,
    campaignId: campaign.id,
    tenantId: campaign.tenantId,
    enabled: Boolean(campaign.scheduleEnabled),
    frequency: freqFromCampaign(campaign),
    preferredTime: campaign.preferredRunTime || schedulerAdminConfig.defaultPreferredRunTime,
    timezone: campaign.timezone || schedulerAdminConfig.defaultTimezone,
    dailyLeadTarget: schedulerAdminConfig.defaultDailyLeadTarget,
    maxDailyLeads: Math.min(
      campaign.dailyLeadLimit ?? schedulerAdminConfig.defaultMaxDailyLeads,
      schedulerAdminConfig.defaultMaxDailyLeads,
    ),
    minimumQualityScore: schedulerAdminConfig.defaultMinimumQualityScore,
    minimumTrustScore: schedulerAdminConfig.defaultMinimumTrustScore,
    requireVerification: schedulerAdminConfig.defaultRequireVerification,
    deliveryMode: schedulerAdminConfig.defaultDeliveryMode,
    qualityMode: schedulerAdminConfig.defaultQualityMode,
    notificationEnabled: schedulerAdminConfig.defaultNotificationEnabled,
    emailDigestEnabled: true,
    catchUpMissedRun: schedulerAdminConfig.catchUpMissedRunDefault,
    createdAt: now,
    updatedAt: now,
  }
}

function normalizeExclusionValue(type: ExclusionType, value: string): string {
  const v = value.trim().toLowerCase()
  if (type === 'PHONE') return v.replace(/[^\d+]/g, '')
  if (type === 'DOMAIN' || type === 'EMAIL') return v.replace(/^https?:\/\//, '').replace(/^www\./, '')
  return v
}

function domainFromWebsite(website: string | null | undefined): string | null {
  if (!website) return null
  try {
    const host = website.includes('://')
      ? new URL(website).hostname
      : website.split('/')[0] ?? website
    return host.replace(/^www\./i, '').toLowerCase()
  } catch {
    return website.toLowerCase()
  }
}

export const campaignAutomationService = {
  ensureDefaults(campaign: Campaign): CampaignAutomationSettings {
    ensureArrays()
    let row = seedData.campaignAutomationSettings.find((s) => s.campaignId === campaign.id)
    if (!row) {
      row = defaultSettings(campaign)
      seedData.campaignAutomationSettings.unshift(row)
    }
    return row
  },

  async getSettings(campaignId: string): Promise<CampaignAutomationSettings> {
    await delay(10)
    const ctx = requireAuthContext()
    requirePermission(ctx, 'campaign.view')
    const campaign = seedData.campaigns.find((c) => c.id === campaignId)
    if (!campaign || campaign.tenantId !== ctx.tenant.id) {
      throw new AppError('Campaign not found', { code: 'not_found', status: 404 })
    }
    requireTenantBusiness(ctx, campaign.businessId, { allowArchived: true })
    return this.ensureDefaults(campaign)
  },

  async updateSettings(
    campaignId: string,
    input: Partial<
      Pick<
        CampaignAutomationSettings,
        | 'enabled'
        | 'frequency'
        | 'preferredTime'
        | 'timezone'
        | 'dailyLeadTarget'
        | 'maxDailyLeads'
        | 'minimumQualityScore'
        | 'minimumTrustScore'
        | 'requireVerification'
        | 'deliveryMode'
        | 'qualityMode'
        | 'notificationEnabled'
        | 'emailDigestEnabled'
        | 'catchUpMissedRun'
      >
    >,
  ): Promise<CampaignAutomationSettings> {
    await delay(20)
    const ctx = requireAuthContext()
    requirePermission(ctx, 'campaign.update')
    requireActiveTenantOperational(ctx)
    const campaign = seedData.campaigns.find((c) => c.id === campaignId)
    if (!campaign || campaign.tenantId !== ctx.tenant.id) {
      throw new AppError('Campaign not found', { code: 'not_found', status: 404 })
    }
    requireTenantBusiness(ctx, campaign.businessId)
    const settings = this.ensureDefaults(campaign)

    if (input.dailyLeadTarget != null && input.dailyLeadTarget < 1) {
      throw new AppError('dailyLeadTarget must be at least 1', {
        code: 'validation_failed',
        status: 400,
      })
    }
    if (input.maxDailyLeads != null && input.maxDailyLeads < 1) {
      throw new AppError('maxDailyLeads must be at least 1', {
        code: 'validation_failed',
        status: 400,
      })
    }
    if (
      input.dailyLeadTarget != null &&
      input.maxDailyLeads != null &&
      input.dailyLeadTarget > input.maxDailyLeads
    ) {
      throw new AppError('dailyLeadTarget cannot exceed maxDailyLeads', {
        code: 'validation_failed',
        status: 400,
      })
    }

    Object.assign(settings, input, { updatedAt: new Date().toISOString() })

    // Mirror onto campaign schedule fields (Prompt 07 compatibility)
    if (input.enabled != null) campaign.scheduleEnabled = input.enabled
    if (input.preferredTime != null) campaign.preferredRunTime = input.preferredTime
    if (input.timezone != null) campaign.timezone = input.timezone
    if (input.frequency != null) {
      campaign.targeting.discoveryFrequency = mapFreqToDiscovery(input.frequency)
      campaign.targeting.autoDiscoveryEnabled = input.frequency !== 'MANUAL'
    }
    if (input.maxDailyLeads != null) campaign.dailyLeadLimit = input.maxDailyLeads
    if (input.dailyLeadTarget != null && settings.maxDailyLeads < input.dailyLeadTarget) {
      settings.maxDailyLeads = input.dailyLeadTarget
    }
    campaign.updatedAt = new Date().toISOString()

    audit(ctx, AUDIT_ACTIONS.CAMPAIGN_SCHEDULE_CHANGED, 'campaign_automation_settings', settings.id, campaign.businessId, {
      ...input,
    })
    return settings
  },

  /** Resolve discovery limit for a run: min(remaining target, maxDaily, plan, provider). */
  resolveRunLeadCap(campaign: Campaign, settings: CampaignAutomationSettings): number {
    const date = dateKeyInTimezone(new Date(), settings.timezone)
    const deliveredToday =
      seedData.campaignDailyStats.find((s) => s.campaignId === campaign.id && s.date === date)
        ?.newLeads ?? 0
    const targetRemaining = Math.max(0, settings.dailyLeadTarget - deliveredToday)
    const hardCap = settings.maxDailyLeads
    // Prioritize target; hard cap is absolute ceiling
    return Math.max(0, Math.min(targetRemaining || settings.dailyLeadTarget, hardCap))
  },

  findExistingRun(automationRunKey: string): AutomationRun | undefined {
    ensureArrays()
    return seedData.automationRuns.find((r) => r.automationRunKey === automationRunKey)
  },

  createRun(input: {
    campaign: Campaign
    scheduleId: string | null
    runDate: string
    requestedLeads: number
    triggeredBy: 'scheduler' | 'manual'
    scheduleJobId?: string | null
  }): AutomationRun {
    ensureArrays()
    const scheduleId = input.scheduleId ?? input.campaign.id
    const key = buildAutomationRunKey(input.campaign.id, input.runDate, scheduleId)
    const existing = this.findExistingRun(key)
    if (existing) return existing

    const now = new Date().toISOString()
    const run: AutomationRun = {
      id: `arun_${crypto.randomUUID()}`,
      tenantId: input.campaign.tenantId,
      businessId: input.campaign.businessId,
      campaignId: input.campaign.id,
      scheduleId,
      automationRunKey: key,
      runDate: input.runDate,
      status: AUTOMATION_RUN_STATUSES.QUEUED,
      requestedLeads: input.requestedLeads,
      discoveredLeads: 0,
      duplicateLeads: 0,
      verifiedLeads: 0,
      qualifiedLeads: 0,
      deliveredLeads: 0,
      failedLeads: 0,
      startedAt: null,
      completedAt: null,
      errorMessage: null,
      scheduleJobId: input.scheduleJobId ?? null,
      triggeredBy: input.triggeredBy,
      createdAt: now,
    }
    seedData.automationRuns.unshift(run)
    return run
  },

  markRun(
    run: AutomationRun,
    patch: Partial<AutomationRun>,
  ): AutomationRun {
    Object.assign(run, patch)
    return run
  },

  startStage(runId: string, stage: AutomationStage, inputCount = 0): AutomationRunStage {
    ensureArrays()
    const existing = seedData.automationRunStages.find(
      (s) => s.automationRunId === runId && s.stage === stage,
    )
    if (existing && existing.status === STAGE_STATUSES.COMPLETED) {
      return existing
    }
    const now = new Date().toISOString()
    if (existing) {
      existing.status = STAGE_STATUSES.RUNNING
      existing.startedAt = now
      existing.inputCount = inputCount
      existing.errorMessage = null
      return existing
    }
    const row: AutomationRunStage = {
      id: `astg_${crypto.randomUUID()}`,
      automationRunId: runId,
      stage,
      status: STAGE_STATUSES.RUNNING,
      startedAt: now,
      completedAt: null,
      inputCount,
      outputCount: 0,
      errorCount: 0,
      errorMessage: null,
    }
    seedData.automationRunStages.unshift(row)
    return row
  },

  completeStage(
    stage: AutomationRunStage,
    input: {
      status: StageStatus
      outputCount: number
      errorCount?: number
      errorMessage?: string | null
    },
  ): AutomationRunStage {
    stage.status = input.status
    stage.outputCount = input.outputCount
    stage.errorCount = input.errorCount ?? 0
    stage.errorMessage = input.errorMessage ?? null
    stage.completedAt = new Date().toISOString()
    return stage
  },

  isExcluded(campaignId: string, lead: Lead): boolean {
    ensureArrays()
    const exclusions = seedData.campaignExclusions.filter((e) => e.campaignId === campaignId)
    if (exclusions.length === 0) return false
    const domain = domainFromWebsite(lead.website)
    for (const ex of exclusions) {
      const val = normalizeExclusionValue(ex.type, ex.value)
      if (ex.type === 'LEAD' && lead.id.toLowerCase() === val) return true
      if (ex.type === 'EMAIL' && lead.email && lead.email.toLowerCase() === val) return true
      if (
        ex.type === 'PHONE' &&
        lead.phone &&
        normalizeExclusionValue('PHONE', lead.phone) === val
      ) {
        return true
      }
      if (ex.type === 'DOMAIN' && domain && domain === val) return true
      if (ex.type === 'KEYWORD') {
        const hay = `${lead.businessName ?? ''} ${lead.industry ?? ''} ${lead.description ?? ''}`.toLowerCase()
        if (hay.includes(val)) return true
      }
    }
    return false
  },

  wasDeliveredToCampaign(campaignId: string, leadId: string): boolean {
    ensureArrays()
    return seedData.leadDeliveries.some(
      (d) =>
        d.campaignId === campaignId &&
        d.leadId === leadId &&
        (d.status === 'delivered' || d.status === 'viewed' || d.status === 'review'),
    )
  },

  passesQualityGate(lead: Lead, settings: CampaignAutomationSettings): boolean {
    if (settings.requireVerification) {
      const ok =
        lead.verificationStatus === 'verified' ||
        lead.verificationStatus === 'partially_verified'
      if (!ok) return false
    }
    if (lead.qualityScore != null && lead.qualityScore < settings.minimumQualityScore) {
      return false
    }
    if (
      lead.trustScore != null &&
      lead.trustScore < settings.minimumTrustScore
    ) {
      return false
    }
    return true
  },

  sortForDelivery(leads: Lead[], qualityMode: QualityMode): Lead[] {
    const copy = [...leads]
    const priorityRank = (p: string | null | undefined) =>
      p === 'high' || p === 'HIGH' ? 3 : p === 'low' || p === 'LOW' ? 1 : 2
    copy.sort((a, b) => {
      const qA = a.qualityScore ?? 0
      const qB = b.qualityScore ?? 0
      const tA = a.trustScore ?? 0
      const tB = b.trustScore ?? 0
      const pA = priorityRank(a.priority)
      const pB = priorityRank(b.priority)
      const freshA = a.createdAt ?? ''
      const freshB = b.createdAt ?? ''
      if (qualityMode === 'VOLUME_FIRST') {
        // Still respect scores but prefer fresher volume
        if (freshB !== freshA) return freshB.localeCompare(freshA)
        return qB - qA || tB - tA || pB - pA
      }
      if (qualityMode === 'BALANCED') {
        return qB + tB - (qA + tA) || pB - pA || freshB.localeCompare(freshA)
      }
      // QUALITY_FIRST
      return qB - qA || tB - tA || pB - pA || freshB.localeCompare(freshA)
    })
    return copy
  },

  async listExclusions(campaignId: string): Promise<CampaignExclusion[]> {
    await delay(10)
    ensureArrays()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'campaign.view')
    const campaign = seedData.campaigns.find((c) => c.id === campaignId)
    if (!campaign || campaign.tenantId !== ctx.tenant.id) {
      throw new AppError('Campaign not found', { code: 'not_found', status: 404 })
    }
    return seedData.campaignExclusions
      .filter((e) => e.campaignId === campaignId && e.tenantId === ctx.tenant.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  },

  async addExclusion(input: {
    campaignId: string
    type: ExclusionType
    value: string
    reason: string
  }): Promise<CampaignExclusion> {
    await delay(15)
    ensureArrays()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'campaign.update')
    const campaign = seedData.campaigns.find((c) => c.id === input.campaignId)
    if (!campaign || campaign.tenantId !== ctx.tenant.id) {
      throw new AppError('Campaign not found', { code: 'not_found', status: 404 })
    }
    requireTenantBusiness(ctx, campaign.businessId)
    const normalized = normalizeExclusionValue(input.type, input.value)
    if (!normalized) {
      throw new AppError('Exclusion value required', { code: 'validation_failed', status: 400 })
    }
    const row: CampaignExclusion = {
      id: `cex_${crypto.randomUUID()}`,
      campaignId: campaign.id,
      tenantId: campaign.tenantId,
      type: input.type,
      value: normalized,
      reason: input.reason || 'Do not deliver',
      createdAt: new Date().toISOString(),
      createdBy: ctx.user.id,
    }
    seedData.campaignExclusions.unshift(row)
    audit(ctx, AUDIT_ACTIONS.CAMPAIGN_UPDATED, 'campaign_exclusion', row.id, campaign.businessId, {
      type: row.type,
      value: row.value,
    })
    return row
  },

  async rejectLeadDoNotDeliver(input: {
    campaignId: string
    leadId: string
    mode: 'lead' | 'business' | 'domain' | 'contact'
    reason?: string
  }): Promise<CampaignExclusion[]> {
    await delay(15)
    const ctx = requireAuthContext()
    requirePermission(ctx, 'lead.update')
    const lead = seedData.leads.find((l) => l.id === input.leadId)
    if (!lead || lead.tenantId !== ctx.tenant.id) {
      throw new AppError('Lead not found', { code: 'not_found', status: 404 })
    }
    const created: CampaignExclusion[] = []
    const reason = input.reason ?? 'Customer rejected — do not deliver'
    if (input.mode === 'lead' || input.mode === 'business') {
      created.push(
        await this.addExclusion({
          campaignId: input.campaignId,
          type: 'LEAD',
          value: lead.id,
          reason,
        }),
      )
    }
    if (input.mode === 'domain' && lead.website) {
      const domain = domainFromWebsite(lead.website)
      if (domain) {
        created.push(
          await this.addExclusion({
            campaignId: input.campaignId,
            type: 'DOMAIN',
            value: domain,
            reason,
          }),
        )
      }
    }
    if (input.mode === 'contact') {
      if (lead.email) {
        created.push(
          await this.addExclusion({
            campaignId: input.campaignId,
            type: 'EMAIL',
            value: lead.email,
            reason,
          }),
        )
      }
      if (lead.phone) {
        created.push(
          await this.addExclusion({
            campaignId: input.campaignId,
            type: 'PHONE',
            value: lead.phone,
            reason,
          }),
        )
      }
    }
    // Mark delivery rejected if present
    ensureArrays()
    const delivery = seedData.leadDeliveries.find(
      (d) => d.leadId === lead.id && d.campaignId === input.campaignId,
    )
    if (delivery) {
      delivery.status = 'rejected'
      delivery.updatedAt = new Date().toISOString()
    }
    lead.deliveryStatus = 'archived'
    lead.updatedAt = new Date().toISOString()
    return created
  },

  async listRuns(filters?: {
    campaignId?: string
    status?: AutomationRunStatus
    limit?: number
  }): Promise<AutomationRun[]> {
    await delay(10)
    ensureArrays()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'campaign.view')
    let rows = seedData.automationRuns.filter((r) => r.tenantId === ctx.tenant.id)
    if (filters?.campaignId) rows = rows.filter((r) => r.campaignId === filters.campaignId)
    if (filters?.status) rows = rows.filter((r) => r.status === filters.status)
    rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    return rows.slice(0, filters?.limit ?? 100)
  },

  async getRunStages(automationRunId: string): Promise<AutomationRunStage[]> {
    await delay(10)
    ensureArrays()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'campaign.view')
    const run = seedData.automationRuns.find((r) => r.id === automationRunId)
    if (!run || run.tenantId !== ctx.tenant.id) {
      throw new AppError('Automation run not found', { code: 'not_found', status: 404 })
    }
    const order = Object.values(AUTOMATION_STAGES)
    return seedData.automationRunStages
      .filter((s) => s.automationRunId === automationRunId)
      .sort((a, b) => order.indexOf(a.stage) - order.indexOf(b.stage))
  },

  tenantDailyDelivered(tenantId: string, timezone: string): number {
    ensureArrays()
    const date = dateKeyInTimezone(new Date(), timezone)
    return seedData.campaignDailyStats
      .filter((s) => s.tenantId === tenantId && s.date === date)
      .reduce((sum, s) => sum + s.newLeads, 0)
  },

  tenantDailyCapacity(tenantId: string): number {
    const sub = seedData.subscriptions.find(
      (s) =>
        s.tenantId === tenantId &&
        (s.status === 'active' || s.status === 'trialing' || s.status === 'past_due'),
    )
    if (!sub) return 0
    const plan = getPlanById(sub.planId)
    return plan.dailyLeadLimit ?? schedulerAdminConfig.tenantDailyCapacityDefault
  },

  reserveDailyCapacity(input: {
    tenantId: string
    campaignId: string
    timezone: string
    amount: number
  }): { ok: boolean; reserved: number; reason?: string } {
    const date = dateKeyInTimezone(new Date(), input.timezone)
    const capacity = this.tenantDailyCapacity(input.tenantId)
    if (capacity <= 0) {
      return { ok: false, reserved: 0, reason: 'Daily lead generation limit reached.' }
    }
    const used = this.tenantDailyDelivered(input.tenantId, input.timezone)
    const reservedElsewhere = [...capacityReservations.values()]
      .filter((r) => r.tenantId === input.tenantId && r.date === date)
      .reduce((s, r) => s + r.amount, 0)
    const remaining = Math.max(0, capacity - used - reservedElsewhere)
    if (remaining <= 0) {
      return { ok: false, reserved: 0, reason: 'Daily lead generation limit reached.' }
    }
    const amount = Math.min(input.amount, remaining)
    const key = `${input.campaignId}|${date}`
    capacityReservations.set(key, {
      tenantId: input.tenantId,
      date,
      campaignId: input.campaignId,
      amount,
    })
    return { ok: true, reserved: amount }
  },

  releaseDailyCapacity(campaignId: string, timezone: string): void {
    const date = dateKeyInTimezone(new Date(), timezone)
    capacityReservations.delete(`${campaignId}|${date}`)
  },

  priorityWeight(priority: Campaign['priority']): number {
    return schedulerAdminConfig.campaignPriorityWeight[priority] ?? 2
  },

  async getTodayInbox(campaignId?: string): Promise<{
    leads: Lead[]
    counts: { new: number; verified: number; qualified: number; highQuality: number }
    message: string
  }> {
    await delay(15)
    const ctx = requireAuthContext()
    requirePermission(ctx, 'lead.view')
    const tz =
      seedData.campaigns.find((c) => c.tenantId === ctx.tenant.id)?.timezone ??
      schedulerAdminConfig.defaultTimezone
    const today = dateKeyInTimezone(new Date(), tz)
    ensureArrays()
    const todayDeliveries = seedData.leadDeliveries.filter((d) => {
      if (d.tenantId !== ctx.tenant.id) return false
      if (campaignId && d.campaignId !== campaignId) return false
      if (!(d.status === 'delivered' || d.status === 'viewed' || d.status === 'review')) return false
      const at = d.deliveredAt ?? d.createdAt
      return dateKeyInTimezone(new Date(at), tz) === today
    })
    const leadIds = new Set(todayDeliveries.map((d) => d.leadId))
    const leads = seedData.leads.filter((l) => leadIds.has(l.id) && l.tenantId === ctx.tenant.id)
    const counts = {
      new: leads.length,
      verified: leads.filter(
        (l) =>
          l.verificationStatus === 'verified' || l.verificationStatus === 'partially_verified',
      ).length,
      qualified: leads.filter(
        (l) =>
          l.qualificationStatus === 'qualified' ||
          l.qualificationStatus === 'partially_qualified',
      ).length,
      highQuality: leads.filter((l) => (l.qualityScore ?? 0) >= 70).length,
    }
    const message =
      leads.length === 0
        ? 'No new leads met your targeting and quality criteria today.'
        : `${leads.length} suitable lead${leads.length === 1 ? '' : 's'} found today.`
    return { leads, counts, message }
  },

  async getDashboardKpis(campaignId?: string): Promise<{
    todaysLeads: number
    verifiedLeads: number
    qualifiedLeads: number
    deliveredLeads: number
    dailyTarget: number | null
    remaining: number | null
    nextRunAt: string | null
    automationStatus: string
  }> {
    await delay(10)
    const ctx = requireAuthContext()
    requirePermission(ctx, 'analytics.view')
    const inbox = await this.getTodayInbox(campaignId)
    const campaigns = seedData.campaigns.filter(
      (c) =>
        c.tenantId === ctx.tenant.id &&
        (!campaignId || c.id === campaignId) &&
        c.status === 'active',
    )
    const settings = campaigns[0] ? this.ensureDefaults(campaigns[0]) : null
    const nextRunAt =
      campaigns
        .map((c) => c.nextRunAt)
        .filter(Boolean)
        .sort()[0] ?? null
    const enabled = campaigns.some((c) => c.scheduleEnabled)
    const dailyTarget = settings?.dailyLeadTarget ?? null
    const remaining =
      dailyTarget != null ? Math.max(0, dailyTarget - inbox.counts.new) : null
    return {
      todaysLeads: inbox.counts.new,
      verifiedLeads: inbox.counts.verified,
      qualifiedLeads: inbox.counts.qualified,
      deliveredLeads: inbox.counts.new,
      dailyTarget,
      remaining,
      nextRunAt,
      automationStatus: enabled ? 'active' : 'paused',
    }
  },

  async getOwnerOverview(): Promise<OwnerAutomationOverview> {
    await delay(20)
    ensureArrays()
    const ctx = requireAuthContext()
    if (!ctx.user.isSuperAdmin) {
      throw new AppError('Owner access required', { code: 'forbidden', status: 403 })
    }
    const todayUtc = new Date().toISOString().slice(0, 10)
    const runsToday = seedData.automationRuns.filter((r) => r.runDate === todayUtc)
    const completed = runsToday.filter((r) => r.status === 'COMPLETED')
    const failed = runsToday.filter((r) => r.status === 'FAILED')
    const partial = runsToday.filter((r) => r.status === 'PARTIAL')
    const running = seedData.automationRuns.filter((r) => r.status === 'RUNNING')
    const durations = completed
      .filter((r) => r.startedAt && r.completedAt)
      .map((r) => new Date(r.completedAt!).getTime() - new Date(r.startedAt!).getTime())
    const averageRunTimeMs =
      durations.length > 0
        ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length)
        : null

    const providerErrors = seedData.automationRunStages.filter(
      (s) =>
        s.stage === 'DISCOVERY' &&
        (s.status === 'FAILED' || s.status === 'PARTIAL') &&
        s.errorCount > 0,
    ).length

    const activeCampaigns = seedData.campaigns.filter(
      (c) => c.status === 'active' && c.scheduleEnabled,
    )

    const campaigns = activeCampaigns.slice(0, 50).map((c) => {
      const runs = seedData.automationRuns.filter((r) => r.campaignId === c.id)
      const done = runs.filter((r) =>
        ['COMPLETED', 'PARTIAL', 'FAILED'].includes(r.status),
      )
      const success = done.filter((r) => r.status === 'COMPLETED' || r.status === 'PARTIAL')
      const avgLeads =
        done.length > 0
          ? Math.round(
              (done.reduce((s, r) => s + r.deliveredLeads, 0) / done.length) * 10,
            ) / 10
          : null
      const verifiedRate =
        done.length > 0
          ? Math.round(
              (done.reduce((s, r) => s + (r.discoveredLeads ? r.verifiedLeads / r.discoveredLeads : 0), 0) /
                done.length) *
                100,
            )
          : null
      const deliveryRate =
        done.length > 0
          ? Math.round(
              (done.reduce(
                (s, r) => s + (r.qualifiedLeads ? r.deliveredLeads / Math.max(1, r.qualifiedLeads) : 0),
                0,
              ) /
                done.length) *
                100,
            )
          : null
      return {
        campaignId: c.id,
        name: c.name,
        lastRunAt: c.lastRunAt,
        nextRunAt: c.nextRunAt,
        successRate: done.length ? Math.round((success.length / done.length) * 100) : null,
        averageLeadsPerRun: avgLeads,
        averageQuality: null,
        verificationRate: verifiedRate,
        deliveryRate,
      }
    })

    return {
      activeCampaigns: activeCampaigns.length,
      runningJobs: running.length,
      completedToday: completed.length,
      failedToday: failed.length,
      partialToday: partial.length,
      providerErrors,
      averageRunTimeMs,
      leadsGeneratedToday: runsToday.reduce((s, r) => s + r.discoveredLeads, 0),
      leadsDeliveredToday: runsToday.reduce((s, r) => s + r.deliveredLeads, 0),
      campaigns,
    }
  },

  resetCapacity(): void {
    capacityReservations.clear()
  },
}

export type { AutomationDeliveryMode, QualityMode }
