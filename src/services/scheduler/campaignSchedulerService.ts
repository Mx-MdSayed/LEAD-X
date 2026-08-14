import type {
  Campaign,
  CampaignAnalyticsSummary,
  CampaignDailyStats,
  CampaignHealth,
  CampaignRunSummary,
  CampaignScheduleJob,
  SkipReason,
  UpdateScheduleInput,
} from '@/types'
import { AUDIT_ACTIONS } from '@/types'
import { seedData } from '@/data/seed'
import { AppError } from '@/lib/errors'
import {
  delay,
  requireAuthContext,
  requirePermission,
  requireTenantBusiness,
  setStoredToken,
  getStoredToken,
} from '@/services/session/context'
import { calculateNextRunAt, dateKeyInTimezone, isValidIanaTimezone } from '@/lib/timezone'
import { resolveDailyLeadLimit, schedulerAdminConfig } from '@/config/scheduler'
import { schedulerLockService } from './schedulerLock'
import { discoveryStrategyService } from './discoveryStrategyService'
import { targetingSuggestionService } from './targetingSuggestionService'
import { leadDiscoveryJobService } from '@/services/leads/leadDiscoveryService'
import { verificationQueueService } from '@/services/verification/verificationQueueService'
import { aiQualificationService } from '@/services/ai/aiQualificationService'
import { leadDeliveryService } from '@/services/delivery/leadDeliveryService'
import { deliveryPolicyService } from '@/services/verification/deliveryPolicyService'
import { creditCheckService } from '@/services/credits/creditCheckService'
import { notificationService } from '@/services/notifications/notificationService'
import { leadProviderConfig } from '@/config/leadProvider'

const scheduleCreditReservations = new Map<
  string,
  { tenantId: string; amount: number }
>()

function ensureArrays() {
  if (!seedData.campaignScheduleJobs) seedData.campaignScheduleJobs = []
  if (!seedData.campaignDailyStats) seedData.campaignDailyStats = []
  if (!seedData.leadDeliveries) seedData.leadDeliveries = []
}

function requireCampaign(ctx: { tenant: { id: string } }, campaignId: string): Campaign {
  const campaign = seedData.campaigns.find((c) => c.id === campaignId)
  if (!campaign || campaign.tenantId !== ctx.tenant.id) {
    throw new AppError('Campaign not found', { code: 'not_found', status: 404 })
  }
  return campaign
}

function defaultScheduleFields(campaign: Campaign): void {
  if (campaign.timezone == null) campaign.timezone = schedulerAdminConfig.defaultTimezone
  if (campaign.preferredRunTime == null) {
    campaign.preferredRunTime = schedulerAdminConfig.defaultPreferredRunTime
  }
  if (campaign.daysOfWeek == null) campaign.daysOfWeek = []
  if (campaign.scheduleEnabled == null) campaign.scheduleEnabled = false
  if (campaign.consecutiveFailures == null) campaign.consecutiveFailures = 0
  if (campaign.allowRepeatedLeads == null) {
    campaign.allowRepeatedLeads = schedulerAdminConfig.allowRepeatedLeadsDefault
  }
  if (campaign.locationExpansionMode == null) {
    campaign.locationExpansionMode = schedulerAdminConfig.locationExpansionModeDefault
  }
  if (campaign.maxRetries == null) campaign.maxRetries = schedulerAdminConfig.defaultMaxRetries
  if (campaign.nextRunAt === undefined) campaign.nextRunAt = null
  if (campaign.lastRunAt === undefined) campaign.lastRunAt = null
  if (campaign.dailyLeadLimit === undefined) campaign.dailyLeadLimit = null
}

function audit(
  ctx: { user: { id: string }; tenant: { id: string } },
  action: string,
  campaign: Campaign,
  metadata?: Record<string, unknown>,
) {
  seedData.auditLogs.unshift({
    id: `audit_${crypto.randomUUID()}`,
    userId: ctx.user.id,
    tenantId: ctx.tenant.id,
    businessId: campaign.businessId,
    action,
    entityType: 'campaign',
    entityId: campaign.id,
    metadata: metadata ?? null,
    timestamp: new Date().toISOString(),
    ipAddress: null,
  })
}

function computeHealth(campaign: Campaign): CampaignHealth {
  defaultScheduleFields(campaign)
  if (campaign.status === 'paused') return 'paused'
  if (campaign.status !== 'active') return 'paused'
  if (campaign.consecutiveFailures >= schedulerAdminConfig.failureErrorThreshold) return 'error'
  const zeros = countConsecutiveZeroRuns(campaign.id)
  if (zeros >= schedulerAdminConfig.zeroResultWarningThreshold) return 'warning'
  return 'healthy'
}

function countConsecutiveZeroRuns(campaignId: string): number {
  ensureArrays()
  const jobs = seedData.campaignScheduleJobs
    .filter(
      (j) =>
        j.campaignId === campaignId &&
        (j.status === 'completed' || j.status === 'partial'),
    )
    .sort((a, b) => b.completedAt!.localeCompare(a.completedAt!))
  let n = 0
  for (const j of jobs) {
    if (j.newLeads === 0) n += 1
    else break
  }
  return n
}

function upsertDailyStats(input: {
  campaign: Campaign
  discovered: number
  duplicates: number
  newLeads: number
  verified: number
  qualified: number
  rejected: number
  creditsUsed: number
  averageQualityScore: number | null
}): CampaignDailyStats {
  ensureArrays()
  const date = dateKeyInTimezone(new Date(), input.campaign.timezone)
  let row = seedData.campaignDailyStats.find(
    (s) => s.campaignId === input.campaign.id && s.date === date,
  )
  const now = new Date().toISOString()
  if (!row) {
    row = {
      id: `cds_${crypto.randomUUID()}`,
      tenantId: input.campaign.tenantId,
      businessId: input.campaign.businessId,
      campaignId: input.campaign.id,
      date,
      discovered: 0,
      duplicates: 0,
      newLeads: 0,
      verified: 0,
      qualified: 0,
      rejected: 0,
      creditsUsed: 0,
      averageQualityScore: null,
      createdAt: now,
      updatedAt: now,
    }
    seedData.campaignDailyStats.unshift(row)
  }
  row.discovered += input.discovered
  row.duplicates += input.duplicates
  row.newLeads += input.newLeads
  row.verified += input.verified
  row.qualified += input.qualified
  row.rejected += input.rejected
  row.creditsUsed += input.creditsUsed
  if (input.averageQualityScore != null) {
    row.averageQualityScore =
      row.averageQualityScore == null
        ? input.averageQualityScore
        : Math.round((row.averageQualityScore + input.averageQualityScore) / 2)
  }
  row.updatedAt = now
  return row
}

function monthlyNewLeadCount(campaign: Campaign): number {
  ensureArrays()
  const nowKey = dateKeyInTimezone(new Date(), campaign.timezone)
  const monthPrefix = nowKey.slice(0, 7)
  return seedData.campaignDailyStats
    .filter((s) => s.campaignId === campaign.id && s.date.startsWith(monthPrefix))
    .reduce((sum, s) => sum + s.newLeads, 0)
}

function dailyNewLeadCount(campaign: Campaign): number {
  ensureArrays()
  const date = dateKeyInTimezone(new Date(), campaign.timezone)
  return (
    seedData.campaignDailyStats.find((s) => s.campaignId === campaign.id && s.date === date)
      ?.newLeads ?? 0
  )
}

function findOwnerUserId(tenantId: string): string | null {
  const owner = seedData.members.find(
    (m) => m.tenantId === tenantId && m.role === 'OWNER' && m.status === 'active',
  )
  return owner?.userId ?? null
}

async function withActorToken<T>(userId: string, fn: () => Promise<T>): Promise<T> {
  const prev = getStoredToken()
  setStoredToken(`mock_token_${userId}`)
  try {
    return await fn()
  } finally {
    setStoredToken(prev)
  }
}

async function reserveScheduleCredits(tenantId: string, reservationId: string) {
  const check = await creditCheckService.canDiscover(tenantId)
  if (!check.allowed) {
    throw new AppError(check.reason ?? 'Insufficient lead credits.', {
      code: 'insufficient_credits',
      status: 402,
    })
  }
  const amount = schedulerAdminConfig.estimatedCreditsPerRun
  scheduleCreditReservations.set(reservationId, { tenantId, amount })
  return amount
}

async function consumeScheduleCredits(reservationId: string): Promise<number> {
  const entry = scheduleCreditReservations.get(reservationId)
  scheduleCreditReservations.delete(reservationId)
  if (!entry) return 0
  const account = seedData.creditAccounts.find((a) => a.tenantId === entry.tenantId)
  if (account) {
    account.usedCredits += entry.amount
    if (account.remainingCredits != null) {
      account.remainingCredits = Math.max(0, account.remainingCredits - entry.amount)
    }
  }
  return entry.amount
}

async function releaseScheduleCredits(reservationId: string): Promise<void> {
  scheduleCreditReservations.delete(reservationId)
}

function createSkippedJob(input: {
  campaign: Campaign
  scheduledFor: string
  skipReason: SkipReason
  triggeredBy: 'scheduler' | 'manual'
  message: string
}): CampaignScheduleJob {
  ensureArrays()
  const now = new Date().toISOString()
  const job: CampaignScheduleJob = {
    id: `csj_${crypto.randomUUID()}`,
    tenantId: input.campaign.tenantId,
    businessId: input.campaign.businessId,
    campaignId: input.campaign.id,
    targetingVersionId: input.campaign.currentTargetingVersionId,
    scheduledFor: input.scheduledFor,
    startedAt: now,
    completedAt: now,
    status: 'skipped',
    discoveryJobId: null,
    resultCount: 0,
    duplicates: 0,
    newLeads: 0,
    verified: 0,
    qualified: 0,
    rejected: 0,
    creditsUsed: 0,
    averageQualityScore: null,
    skipReason: input.skipReason,
    errorMessage: input.message,
    retryCount: 0,
    triggeredBy: input.triggeredBy,
    createdAt: now,
    updatedAt: now,
  }
  seedData.campaignScheduleJobs.unshift(job)
  return job
}

function toSummary(job: CampaignScheduleJob, message: string): CampaignRunSummary {
  return {
    scheduleJobId: job.id,
    campaignId: job.campaignId,
    scheduledFor: job.scheduledFor,
    startedAt: job.startedAt,
    completedAt: job.completedAt,
    status: job.status,
    recordsFound: job.resultCount,
    duplicates: job.duplicates,
    newLeads: job.newLeads,
    verified: job.verified,
    qualified: job.qualified,
    rejected: job.rejected,
    creditsUsed: job.creditsUsed,
    skipReason: job.skipReason,
    errorMessage: job.errorMessage,
    message,
  }
}

async function executeCampaignPipeline(input: {
  campaign: Campaign
  scheduledFor: string
  triggeredBy: 'scheduler' | 'manual'
  actorUserId: string
}): Promise<CampaignRunSummary> {
  ensureArrays()
  defaultScheduleFields(input.campaign)
  const campaign = input.campaign

  // Idempotency: one job per campaignId + scheduledFor
  const existing = seedData.campaignScheduleJobs.find(
    (j) =>
      j.campaignId === campaign.id &&
      j.scheduledFor === input.scheduledFor &&
      j.status !== 'cancelled' &&
      j.status !== 'failed',
  )
  if (existing && input.triggeredBy === 'scheduler') {
    return toSummary(existing, 'Idempotent: schedule job already exists for this slot.')
  }

  // Status gates
  if (campaign.status === 'paused') {
    return toSummary(
      createSkippedJob({
        campaign,
        scheduledFor: input.scheduledFor,
        skipReason: 'CAMPAIGN_PAUSED',
        triggeredBy: input.triggeredBy,
        message: 'Campaign is paused — discovery skipped.',
      }),
      'Campaign paused — skipped.',
    )
  }
  if (campaign.status === 'draft') {
    return toSummary(
      createSkippedJob({
        campaign,
        scheduledFor: input.scheduledFor,
        skipReason: 'CAMPAIGN_DRAFT',
        triggeredBy: input.triggeredBy,
        message: 'Draft campaigns cannot run discovery.',
      }),
      'Draft — skipped.',
    )
  }
  if (campaign.status === 'archived') {
    return toSummary(
      createSkippedJob({
        campaign,
        scheduledFor: input.scheduledFor,
        skipReason: 'CAMPAIGN_ARCHIVED',
        triggeredBy: input.triggeredBy,
        message: 'Archived campaigns cannot run discovery.',
      }),
      'Archived — skipped.',
    )
  }

  // Business status gate — archived/paused businesses cannot generate leads
  const business = seedData.businesses.find((b) => b.id === campaign.businessId)
  if (
    !business ||
    business.deletedAt ||
    business.status === 'archived' ||
    business.status === 'paused'
  ) {
    return toSummary(
      createSkippedJob({
        campaign,
        scheduledFor: input.scheduledFor,
        skipReason: 'BUSINESS_INACTIVE',
        triggeredBy: input.triggeredBy,
        message: 'Business is paused or archived — discovery skipped.',
      }),
      'Business inactive — skipped.',
    )
  }

  if (campaign.status !== 'active') {
    throw new AppError('Campaign is not active', { code: 'campaign_not_active', status: 400 })
  }

  if (input.triggeredBy === 'scheduler' && !campaign.scheduleEnabled) {
    return toSummary(
      createSkippedJob({
        campaign,
        scheduledFor: input.scheduledFor,
        skipReason: 'SCHEDULE_DISABLED',
        triggeredBy: input.triggeredBy,
        message: 'Schedule is disabled.',
      }),
      'Schedule disabled — skipped.',
    )
  }

  // In-progress discovery prevention
  const openDiscovery = seedData.leadDiscoveryJobs.find(
    (j) =>
      j.campaignId === campaign.id &&
      (j.status === 'queued' || j.status === 'running') &&
      !j.preview,
  )
  if (openDiscovery) {
    if (input.triggeredBy === 'manual') {
      throw new AppError('A lead discovery job is already running for this campaign.', {
        code: 'discovery_in_progress',
        status: 409,
      })
    }
    return toSummary(
      createSkippedJob({
        campaign,
        scheduledFor: input.scheduledFor,
        skipReason: 'JOB_IN_PROGRESS',
        triggeredBy: input.triggeredBy,
        message: 'Discovery already in progress.',
      }),
      'Discovery already running — skipped.',
    )
  }

  const dailyLimit = resolveDailyLeadLimit(
    campaign.targeting.dailyLeadPreference,
    campaign.targeting.customDailyLeadPreference,
    campaign.dailyLeadLimit,
  )
  if (dailyNewLeadCount(campaign) >= dailyLimit) {
    return toSummary(
      createSkippedJob({
        campaign,
        scheduledFor: input.scheduledFor,
        skipReason: 'DAILY_LIMIT_REACHED',
        triggeredBy: input.triggeredBy,
        message: 'Daily lead limit reached.',
      }),
      'Daily lead limit reached.',
    )
  }

  const accountForLimit = seedData.creditAccounts.find((a) => a.tenantId === campaign.tenantId)
  const monthlyCap = accountForLimit?.monthlyLimit ?? null
  // Monthly lead limit uses credit monthly limit as soft ceiling when set
  if (monthlyCap != null && monthlyNewLeadCount(campaign) >= monthlyCap) {
    return toSummary(
      createSkippedJob({
        campaign,
        scheduledFor: input.scheduledFor,
        skipReason: 'MONTHLY_LIMIT_REACHED',
        triggeredBy: input.triggeredBy,
        message: 'Monthly lead limit reached.',
      }),
      'Monthly lead limit reached.',
    )
  }

  const creditCheck = await creditCheckService.canDiscover(campaign.tenantId)
  if (!creditCheck.allowed) {
    return toSummary(
      createSkippedJob({
        campaign,
        scheduledFor: input.scheduledFor,
        skipReason: 'INSUFFICIENT_CREDITS',
        triggeredBy: input.triggeredBy,
        message: creditCheck.reason ?? 'Insufficient lead credits.',
      }),
      'Insufficient credits — skipped.',
    )
  }

  const remainingDaily = Math.max(0, dailyLimit - dailyNewLeadCount(campaign))
  const limit = Math.min(remainingDaily, leadProviderConfig.standardDiscoveryLimit)

  // Cost control — estimate before provider call
  const estimatedCost = schedulerAdminConfig.estimatedCreditsPerRun
  const account = seedData.creditAccounts.find((a) => a.tenantId === campaign.tenantId)
  const remainingCredits =
    account?.remainingCredits != null
      ? account.remainingCredits
      : account?.monthlyLimit == null
        ? null
        : Math.max(0, account.monthlyLimit - account.usedCredits)
  if (remainingCredits != null && remainingCredits < estimatedCost) {
    return toSummary(
      createSkippedJob({
        campaign,
        scheduledFor: input.scheduledFor,
        skipReason: 'INSUFFICIENT_CREDITS',
        triggeredBy: input.triggeredBy,
        message: 'Estimated provider cost exceeds remaining credits.',
      }),
      'Insufficient credits for estimated cost — skipped.',
    )
  }

  const now = new Date().toISOString()
  const scheduleJob: CampaignScheduleJob = {
    id: `csj_${crypto.randomUUID()}`,
    tenantId: campaign.tenantId,
    businessId: campaign.businessId,
    campaignId: campaign.id,
    targetingVersionId: campaign.currentTargetingVersionId,
    scheduledFor: input.scheduledFor,
    startedAt: now,
    completedAt: null,
    status: 'running',
    discoveryJobId: null,
    resultCount: 0,
    duplicates: 0,
    newLeads: 0,
    verified: 0,
    qualified: 0,
    rejected: 0,
    creditsUsed: 0,
    averageQualityScore: null,
    skipReason: null,
    errorMessage: null,
    retryCount: 0,
    triggeredBy: input.triggeredBy,
    createdAt: now,
    updatedAt: now,
  }
  seedData.campaignScheduleJobs.unshift(scheduleJob)

  const reservationId = `sres_${scheduleJob.id}`
  let creditsUsed = 0

  try {
    await reserveScheduleCredits(campaign.tenantId, reservationId)
    audit(
      { user: { id: input.actorUserId }, tenant: { id: campaign.tenantId } },
      AUDIT_ACTIONS.CREDITS_RESERVED,
      campaign,
      { reservationId, amount: estimatedCost },
    )

    audit(
      { user: { id: input.actorUserId }, tenant: { id: campaign.tenantId } },
      input.triggeredBy === 'manual'
        ? AUDIT_ACTIONS.CAMPAIGN_MANUAL_RUN
        : AUDIT_ACTIONS.CAMPAIGN_SCHEDULED_RUN,
      campaign,
      { scheduleJobId: scheduleJob.id, scheduledFor: input.scheduledFor },
    )

    // Apply rotation plan note into request via existing discovery (uses campaign targeting).
    // Strategy is recorded for audit; discovery still uses campaign targeting snapshot.
    const runIndex = discoveryStrategyService.runIndexForCampaign(
      campaign.id,
      campaign.timezone,
    )
    const planNote = discoveryStrategyService.buildQueryPlan(campaign, runIndex)

    const discoveryJob = await withActorToken(input.actorUserId, async () =>
      leadDiscoveryJobService.createJob({
        campaignId: campaign.id,
        preview: false,
        limit,
      }),
    )

    scheduleJob.discoveryJobId = discoveryJob.id
    scheduleJob.resultCount = discoveryJob.totalFetched
    scheduleJob.duplicates = discoveryJob.totalDuplicates
    scheduleJob.newLeads = discoveryJob.totalNewLeads
    scheduleJob.updatedAt = new Date().toISOString()

    // Collect new leads from this discovery job
    const newLeads = seedData.leads.filter((l) => l.discoveryJobId === discoveryJob.id)

    // Verification → Qualification → Delivery pipeline
    let verified = 0
    let qualified = 0
    let rejected = 0
    const qualityScores: number[] = []

    for (const lead of newLeads) {
      try {
        await withActorToken(input.actorUserId, async () => {
          await verificationQueueService.enqueueLead(lead.id)
        })
        const refreshed = seedData.leads.find((l) => l.id === lead.id)!
        if (
          refreshed.verificationStatus === 'verified' ||
          refreshed.verificationStatus === 'partially_verified'
        ) {
          verified += 1
        } else if (refreshed.verificationStatus === 'failed') {
          rejected += 1
        }
      } catch {
        // Partial verification failure — continue
      }

      try {
        await withActorToken(input.actorUserId, async () => {
          await aiQualificationService.qualifyLead(lead.id)
        })
        const refreshed = seedData.leads.find((l) => l.id === lead.id)!
        if (
          refreshed.qualificationStatus === 'qualified' ||
          refreshed.qualificationStatus === 'partially_qualified'
        ) {
          qualified += 1
        }
        if (refreshed.qualityScore != null) qualityScores.push(refreshed.qualityScore)
      } catch {
        // Qualification may fail — lead can still be delivered as pending qualification
      }

      try {
        await withActorToken(input.actorUserId, async () => {
          const refreshed = seedData.leads.find((l) => l.id === lead.id)
          if (!refreshed) return
          if (deliveryPolicyService.canDeliver(refreshed)) {
            await leadDeliveryService.deliverLead(lead.id, { scheduleJobId: scheduleJob.id })
          }
          // FAILED / blocked by policy — do not deliver as high-confidence
        })
      } catch {
        // Delivery failure for one lead should not fail the job
      }
    }

    creditsUsed = await consumeScheduleCredits(reservationId)
    campaign.creditsUsed += creditsUsed
    audit(
      { user: { id: input.actorUserId }, tenant: { id: campaign.tenantId } },
      AUDIT_ACTIONS.CREDITS_CONSUMED,
      campaign,
      { reservationId, amount: creditsUsed },
    )

    const avgQuality =
      qualityScores.length > 0
        ? Math.round(qualityScores.reduce((a, b) => a + b, 0) / qualityScores.length)
        : null

    scheduleJob.verified = verified
    scheduleJob.qualified = qualified
    scheduleJob.rejected = rejected
    scheduleJob.creditsUsed = creditsUsed
    scheduleJob.averageQualityScore = avgQuality
    scheduleJob.status =
      discoveryJob.status === 'failed'
        ? 'failed'
        : discoveryJob.status === 'partial' ||
            (discoveryJob.totalFetched > 0 &&
              newLeads.length < discoveryJob.totalNormalized)
          ? 'partial'
          : 'completed'
    scheduleJob.completedAt = new Date().toISOString()
    scheduleJob.updatedAt = scheduleJob.completedAt
    scheduleJob.errorMessage = discoveryJob.errorMessage

    campaign.lastRunAt = scheduleJob.completedAt
    campaign.consecutiveFailures = 0
    if (campaign.scheduleEnabled && campaign.targeting.discoveryFrequency !== 'manual') {
      campaign.nextRunAt = calculateNextRunAt({
        timezone: campaign.timezone,
        preferredRunTime: campaign.preferredRunTime,
        daysOfWeek: campaign.daysOfWeek,
        frequency: campaign.targeting.discoveryFrequency,
        from: new Date(scheduleJob.completedAt),
      })
    }
    campaign.updatedAt = scheduleJob.completedAt

    upsertDailyStats({
      campaign,
      discovered: discoveryJob.totalFetched,
      duplicates: discoveryJob.totalDuplicates,
      newLeads: discoveryJob.totalNewLeads,
      verified,
      qualified,
      rejected,
      creditsUsed,
      averageQualityScore: avgQuality,
    })

    await notificationService.notifyDailySummary({
      tenantId: campaign.tenantId,
      userId: input.actorUserId,
      campaignId: campaign.id,
      campaignName: campaign.name,
      newLeads: discoveryJob.totalNewLeads,
    })
    await notificationService.maybeNotifyLowCredits(campaign.tenantId, input.actorUserId)

    void planNote

    return toSummary(
      scheduleJob,
      discoveryJob.totalNewLeads === 0
        ? discoveryJob.totalFetched === 0
          ? 'No matching records were found for this targeting.'
          : 'No new leads after deduplication.'
        : `Delivered ${discoveryJob.totalNewLeads} new lead(s).`,
    )
  } catch (error) {
    await releaseScheduleCredits(reservationId)
    audit(
      { user: { id: input.actorUserId }, tenant: { id: campaign.tenantId } },
      AUDIT_ACTIONS.CREDITS_RELEASED,
      campaign,
      { reservationId },
    )

    const message =
      error instanceof AppError ? error.message : 'Scheduled discovery failed unexpectedly.'
    const code = error instanceof AppError ? error.code : 'unknown'
    scheduleJob.status = 'failed'
    scheduleJob.errorMessage = message
    scheduleJob.completedAt = new Date().toISOString()
    scheduleJob.updatedAt = scheduleJob.completedAt
    campaign.consecutiveFailures += 1
    campaign.lastRunAt = scheduleJob.completedAt
    campaign.updatedAt = scheduleJob.completedAt

    if (campaign.scheduleEnabled) {
      campaign.nextRunAt = calculateNextRunAt({
        timezone: campaign.timezone,
        preferredRunTime: campaign.preferredRunTime,
        daysOfWeek: campaign.daysOfWeek,
        frequency: campaign.targeting.discoveryFrequency,
        from: new Date(),
      })
    }

    seedData.auditLogs.unshift({
      id: `audit_${crypto.randomUUID()}`,
      userId: input.actorUserId,
      tenantId: campaign.tenantId,
      businessId: campaign.businessId,
      action: AUDIT_ACTIONS.LEAD_DISCOVERY_FAILED,
      entityType: 'campaign_schedule_job',
      entityId: scheduleJob.id,
      metadata: { code, message },
      timestamp: scheduleJob.completedAt,
      ipAddress: null,
    })

    if (campaign.consecutiveFailures >= schedulerAdminConfig.failureErrorThreshold) {
      await notificationService.notifyCampaignFailure({
        tenantId: campaign.tenantId,
        userId: input.actorUserId,
        campaignId: campaign.id,
        campaignName: campaign.name,
        message: 'Automatic lead generation requires attention.',
      })
    }

    // Non-retryable errors propagate for manual run UX
    if (
      input.triggeredBy === 'manual' &&
      !schedulerAdminConfig.retryableErrorCodes.includes(String(code))
    ) {
      throw error
    }

    return toSummary(scheduleJob, message)
  }
}

export const campaignSchedulerService = {
  async registerCampaign(campaignId: string): Promise<Campaign> {
    await delay(20)
    const ctx = requireAuthContext()
    requirePermission(ctx, 'campaign.update')
    const campaign = requireCampaign(ctx, campaignId)
    requireTenantBusiness(ctx, campaign.businessId)
    defaultScheduleFields(campaign)

    if (campaign.targeting.discoveryFrequency === 'manual') {
      campaign.scheduleEnabled = false
      campaign.nextRunAt = null
    } else {
      campaign.scheduleEnabled = true
      campaign.targeting.autoDiscoveryEnabled = true
      campaign.nextRunAt = calculateNextRunAt({
        timezone: campaign.timezone,
        preferredRunTime: campaign.preferredRunTime,
        daysOfWeek: campaign.daysOfWeek,
        frequency: campaign.targeting.discoveryFrequency,
      })
    }
    campaign.updatedAt = new Date().toISOString()
    audit(ctx, AUDIT_ACTIONS.CAMPAIGN_SCHEDULE_ENABLED, campaign, {
      nextRunAt: campaign.nextRunAt,
      frequency: campaign.targeting.discoveryFrequency,
    })
    return campaign
  },

  async updateSchedule(campaignId: string, input: UpdateScheduleInput): Promise<Campaign> {
    await delay(20)
    const ctx = requireAuthContext()
    requirePermission(ctx, 'campaign.update')
    const campaign = requireCampaign(ctx, campaignId)
    requireTenantBusiness(ctx, campaign.businessId)
    defaultScheduleFields(campaign)

    if (input.timezone != null) {
      if (!isValidIanaTimezone(input.timezone)) {
        throw new AppError('Invalid IANA timezone', { code: 'validation_failed', status: 400 })
      }
      campaign.timezone = input.timezone
    }
    if (input.preferredRunTime != null) campaign.preferredRunTime = input.preferredRunTime
    if (input.daysOfWeek != null) campaign.daysOfWeek = input.daysOfWeek
    if (input.dailyLeadLimit !== undefined) campaign.dailyLeadLimit = input.dailyLeadLimit
    if (input.allowRepeatedLeads != null) campaign.allowRepeatedLeads = input.allowRepeatedLeads
    if (input.locationExpansionMode != null) {
      campaign.locationExpansionMode = input.locationExpansionMode
    }
    if (input.discoveryFrequency != null) {
      campaign.targeting.discoveryFrequency = input.discoveryFrequency
    }
    if (input.scheduleEnabled != null) campaign.scheduleEnabled = input.scheduleEnabled

    if (campaign.scheduleEnabled && campaign.targeting.discoveryFrequency !== 'manual') {
      campaign.nextRunAt = calculateNextRunAt({
        timezone: campaign.timezone,
        preferredRunTime: campaign.preferredRunTime,
        daysOfWeek: campaign.daysOfWeek,
        frequency: campaign.targeting.discoveryFrequency,
      })
    } else {
      campaign.nextRunAt = null
      if (campaign.targeting.discoveryFrequency === 'manual') {
        campaign.scheduleEnabled = false
      }
    }
    campaign.updatedAt = new Date().toISOString()
    audit(ctx, AUDIT_ACTIONS.CAMPAIGN_SCHEDULE_CHANGED, campaign, { ...input })
    return campaign
  },

  async pauseSchedule(campaignId: string): Promise<Campaign> {
    await delay(15)
    const ctx = requireAuthContext()
    requirePermission(ctx, 'campaign.pause')
    const campaign = requireCampaign(ctx, campaignId)
    defaultScheduleFields(campaign)
    campaign.scheduleEnabled = false
    campaign.nextRunAt = null
    campaign.updatedAt = new Date().toISOString()
    audit(ctx, AUDIT_ACTIONS.CAMPAIGN_SCHEDULE_PAUSED, campaign)
    return campaign
  },

  async resumeSchedule(campaignId: string): Promise<Campaign> {
    await delay(15)
    const ctx = requireAuthContext()
    requirePermission(ctx, 'campaign.resume')
    const campaign = requireCampaign(ctx, campaignId)
    if (campaign.status !== 'active') {
      throw new AppError('Only active campaigns can resume scheduling', {
        code: 'campaign_not_active',
        status: 400,
      })
    }
    defaultScheduleFields(campaign)
    if (campaign.targeting.discoveryFrequency === 'manual') {
      campaign.targeting.discoveryFrequency = 'daily'
    }
    campaign.scheduleEnabled = true
    campaign.nextRunAt = calculateNextRunAt({
      timezone: campaign.timezone,
      preferredRunTime: campaign.preferredRunTime,
      daysOfWeek: campaign.daysOfWeek,
      frequency: campaign.targeting.discoveryFrequency,
    })
    campaign.updatedAt = new Date().toISOString()
    audit(ctx, AUDIT_ACTIONS.CAMPAIGN_SCHEDULE_RESUMED, campaign, {
      nextRunAt: campaign.nextRunAt,
    })
    return campaign
  },

  calculateNextRun(
    campaign: Pick<
      Campaign,
      'timezone' | 'preferredRunTime' | 'daysOfWeek' | 'targeting'
    >,
    from?: Date,
  ): string | null {
    return calculateNextRunAt({
      timezone: campaign.timezone || schedulerAdminConfig.defaultTimezone,
      preferredRunTime: campaign.preferredRunTime || schedulerAdminConfig.defaultPreferredRunTime,
      daysOfWeek: campaign.daysOfWeek,
      frequency: campaign.targeting.discoveryFrequency,
      from,
    })
  },

  async executeDueCampaigns(now: Date = new Date()): Promise<CampaignRunSummary[]> {
    ensureArrays()
    const results: CampaignRunSummary[] = []
    const due = seedData.campaigns.filter((c) => {
      defaultScheduleFields(c)
      return (
        c.scheduleEnabled &&
        c.nextRunAt != null &&
        new Date(c.nextRunAt).getTime() <= now.getTime()
      )
    })

    for (const campaign of due) {
      const lockKey = `schedule:${campaign.id}`
      const summary = await schedulerLockService.withLock(lockKey, async () => {
        const actor =
          findOwnerUserId(campaign.tenantId) ??
          seedData.members.find((m) => m.tenantId === campaign.tenantId)?.userId
        if (!actor) {
          return createSkippedJob({
            campaign,
            scheduledFor: campaign.nextRunAt ?? now.toISOString(),
            skipReason: 'SCHEDULE_DISABLED',
            triggeredBy: 'scheduler',
            message: 'No actor available for scheduled run.',
          })
        }
        // Re-check under lock
        if (!campaign.nextRunAt || new Date(campaign.nextRunAt) > now) {
          return null
        }
        const scheduledFor = campaign.nextRunAt
        return executeCampaignPipeline({
          campaign,
          scheduledFor,
          triggeredBy: 'scheduler',
          actorUserId: actor,
        })
      })
      if (summary && 'scheduleJobId' in summary) results.push(summary)
      else if (summary && 'id' in summary) results.push(toSummary(summary, summary.errorMessage ?? ''))
    }
    return results
  },

  async runNow(campaignId: string): Promise<CampaignRunSummary> {
    await delay(30)
    const ctx = requireAuthContext()
    requirePermission(ctx, 'lead.discover')
    const campaign = requireCampaign(ctx, campaignId)
    requireTenantBusiness(ctx, campaign.businessId)

    if (campaign.status !== 'active') {
      throw new AppError(
        campaign.status === 'paused'
          ? 'Paused campaigns cannot run. Resume first.'
          : 'Only active campaigns can run discovery.',
        { code: 'campaign_not_active', status: 400 },
      )
    }

    const lock = await schedulerLockService.acquire(`schedule:${campaign.id}`)
    if (!lock) {
      throw new AppError('A lead discovery job is already running for this campaign.', {
        code: 'discovery_in_progress',
        status: 409,
      })
    }
    try {
      const scheduledFor = new Date().toISOString()
      return await executeCampaignPipeline({
        campaign,
        scheduledFor,
        triggeredBy: 'manual',
        actorUserId: ctx.user.id,
      })
    } finally {
      lock.release()
    }
  },

  async retryScheduleJob(jobId: string): Promise<CampaignRunSummary> {
    await delay(20)
    ensureArrays()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'lead.discover')
    const previous = seedData.campaignScheduleJobs.find((j) => j.id === jobId)
    if (!previous || previous.tenantId !== ctx.tenant.id) {
      throw new AppError('Schedule job not found', { code: 'not_found', status: 404 })
    }
    if (previous.status !== 'failed') {
      throw new AppError('Only failed jobs can be retried', {
        code: 'validation_failed',
        status: 400,
      })
    }
    const campaign = requireCampaign(ctx, previous.campaignId)
    defaultScheduleFields(campaign)
    if (previous.retryCount >= campaign.maxRetries) {
      throw new AppError('Maximum retries reached', {
        code: 'validation_failed',
        status: 400,
      })
    }
    // Non-retryable skip reasons
    if (
      previous.skipReason &&
      ['INSUFFICIENT_CREDITS', 'CAMPAIGN_ARCHIVED', 'CAMPAIGN_DRAFT', 'PLAN_LIMIT_REACHED'].includes(
        previous.skipReason,
      )
    ) {
      throw new AppError('This failure is not retryable', {
        code: 'validation_failed',
        status: 400,
      })
    }

    const result = await this.runNow(campaign.id)
    const job = seedData.campaignScheduleJobs.find((j) => j.id === result.scheduleJobId)
    if (job) job.retryCount = previous.retryCount + 1
    return result
  },

  async listScheduleJobs(campaignId: string): Promise<CampaignScheduleJob[]> {
    await delay(10)
    ensureArrays()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'campaign.view')
    requireCampaign(ctx, campaignId)
    return seedData.campaignScheduleJobs
      .filter((j) => j.campaignId === campaignId && j.tenantId === ctx.tenant.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  },

  async getAnalytics(campaignId: string): Promise<CampaignAnalyticsSummary> {
    await delay(15)
    ensureArrays()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'analytics.view')
    const campaign = requireCampaign(ctx, campaignId)
    defaultScheduleFields(campaign)

    const leads = seedData.leads.filter(
      (l) => l.campaignId === campaignId && l.tenantId === ctx.tenant.id,
    )
    const jobs = seedData.campaignScheduleJobs.filter((j) => j.campaignId === campaignId)
    const totalDiscovered = jobs.reduce((s, j) => s + j.resultCount, 0)
    const totalNew = leads.length
    const totalDuplicates = jobs.reduce((s, j) => s + j.duplicates, 0)
    const totalVerified = leads.filter(
      (l) =>
        l.verificationStatus === 'verified' || l.verificationStatus === 'partially_verified',
    ).length
    const totalQualified = leads.filter(
      (l) =>
        l.qualificationStatus === 'qualified' ||
        l.qualificationStatus === 'partially_qualified',
    ).length
    const totalRejected = leads.filter((l) => l.verificationStatus === 'failed').length
    const scores = leads
      .map((l) => l.qualityScore)
      .filter((s): s is number => s != null)
    const averageQualityScore =
      scores.length > 0 ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null
    const creditsUsed = jobs.reduce((s, j) => s + j.creditsUsed, 0) + campaign.creditsUsed
    const zeros = countConsecutiveZeroRuns(campaignId)
    const health = (() => {
      const h = computeHealth(campaign)
      if (h === 'healthy' && zeros >= schedulerAdminConfig.zeroResultWarningThreshold) {
        return 'warning' as CampaignHealth
      }
      // Limit reached check
      const dailyLimit = resolveDailyLeadLimit(
        campaign.targeting.dailyLeadPreference,
        campaign.targeting.customDailyLeadPreference,
        campaign.dailyLeadLimit,
      )
      if (dailyNewLeadCount(campaign) >= dailyLimit) return 'limit_reached'
      return h
    })()

    return {
      totalDiscovered,
      totalNew,
      totalDuplicates,
      totalVerified,
      totalQualified,
      totalRejected,
      averageQualityScore,
      creditsUsed,
      health,
      nextRunAt: campaign.nextRunAt,
      lastRunAt: campaign.lastRunAt,
      consecutiveFailures: campaign.consecutiveFailures,
      zeroResultSuggestion: targetingSuggestionService.zeroResultMessage(zeros),
    }
  },

  async getDailyStats(
    campaignId: string,
    days = 30,
  ): Promise<CampaignDailyStats[]> {
    await delay(10)
    ensureArrays()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'analytics.view')
    const campaign = requireCampaign(ctx, campaignId)
    const cutoff = new Date()
    cutoff.setUTCDate(cutoff.getUTCDate() - days)
    const cutoffKey = dateKeyInTimezone(cutoff, campaign.timezone)
    return seedData.campaignDailyStats
      .filter(
        (s) =>
          s.campaignId === campaignId &&
          s.tenantId === ctx.tenant.id &&
          s.date >= cutoffKey,
      )
      .sort((a, b) => a.date.localeCompare(b.date))
  },

  resetCredits(): void {
    scheduleCreditReservations.clear()
  },
}
