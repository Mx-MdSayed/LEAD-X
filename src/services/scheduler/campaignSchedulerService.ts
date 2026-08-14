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
import { campaignAutomationService } from '@/services/automation/campaignAutomationService'
import { planLimitService } from '@/services/limits/planLimitService'
import { AUTOMATION_RUN_STATUSES, AUTOMATION_STAGES, STAGE_STATUSES } from '@/types'

const scheduleCreditReservations = new Map<
  string,
  { tenantId: string; amount: number }
>()

function ensureArrays() {
  if (!seedData.campaignScheduleJobs) seedData.campaignScheduleJobs = []
  if (!seedData.campaignDailyStats) seedData.campaignDailyStats = []
  if (!seedData.leadDeliveries) seedData.leadDeliveries = []
  if (!seedData.campaignAutomationSettings) seedData.campaignAutomationSettings = []
  if (!seedData.automationRuns) seedData.automationRuns = []
  if (!seedData.automationRunStages) seedData.automationRunStages = []
  if (!seedData.campaignExclusions) seedData.campaignExclusions = []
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
  if (campaign.status === 'completed') {
    return toSummary(
      createSkippedJob({
        campaign,
        scheduledFor: input.scheduledFor,
        skipReason: 'CAMPAIGN_ARCHIVED',
        triggeredBy: input.triggeredBy,
        message: 'Completed campaigns cannot run automation.',
      }),
      'Completed — skipped.',
    )
  }

  const automationSettings = campaignAutomationService.ensureDefaults(campaign)
  if (input.triggeredBy === 'scheduler' && !automationSettings.enabled) {
    return toSummary(
      createSkippedJob({
        campaign,
        scheduledFor: input.scheduledFor,
        skipReason: 'SCHEDULE_DISABLED',
        triggeredBy: input.triggeredBy,
        message: 'Automation is disabled for this campaign.',
      }),
      'Automation disabled — skipped.',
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
  const targetCap = campaignAutomationService.resolveRunLeadCap(campaign, automationSettings)
  const planDaily = await planLimitService.canUseFeature(campaign.tenantId, 'daily_leads')
  if (!planDaily.allowed) {
    const skip = createSkippedJob({
      campaign,
      scheduledFor: input.scheduledFor,
      skipReason: 'PLAN_LIMIT_REACHED',
      triggeredBy: input.triggeredBy,
      message: 'Daily lead generation limit reached.',
    })
    await notificationService.notifyLimitReached({
      tenantId: campaign.tenantId,
      userId: input.actorUserId,
      campaignId: campaign.id,
      campaignName: campaign.name,
      kind: 'daily',
    })
    audit(
      { user: { id: input.actorUserId }, tenant: { id: campaign.tenantId } },
      AUDIT_ACTIONS.AUTOMATION_LIMIT_REACHED,
      campaign,
      { reason: planDaily.reason },
    )
    return toSummary(skip, 'Daily lead generation limit reached.')
  }

  const capacity = campaignAutomationService.reserveDailyCapacity({
    tenantId: campaign.tenantId,
    campaignId: campaign.id,
    timezone: automationSettings.timezone,
    amount: Math.min(remainingDaily, targetCap, automationSettings.maxDailyLeads),
  })
  if (!capacity.ok) {
    const skip = createSkippedJob({
      campaign,
      scheduledFor: input.scheduledFor,
      skipReason: 'DAILY_LIMIT_REACHED',
      triggeredBy: input.triggeredBy,
      message: capacity.reason ?? 'Daily lead generation limit reached.',
    })
    await notificationService.notifyLimitReached({
      tenantId: campaign.tenantId,
      userId: input.actorUserId,
      campaignId: campaign.id,
      campaignName: campaign.name,
      kind: 'daily',
    })
    return toSummary(skip, capacity.reason ?? 'Daily limit reached.')
  }

  const limit = Math.min(
    capacity.reserved,
    remainingDaily,
    automationSettings.maxDailyLeads,
    leadProviderConfig.standardDiscoveryLimit,
  )

  const runDate = dateKeyInTimezone(new Date(input.scheduledFor), automationSettings.timezone)
  const scheduleId = campaign.id
  const automationRunKeyExisting = campaignAutomationService.findExistingRun(
    `${campaign.id}|${runDate}|${scheduleId}`,
  )
  if (
    automationRunKeyExisting &&
    automationRunKeyExisting.status !== AUTOMATION_RUN_STATUSES.FAILED &&
    automationRunKeyExisting.status !== AUTOMATION_RUN_STATUSES.CANCELLED &&
    automationRunKeyExisting.status !== AUTOMATION_RUN_STATUSES.SKIPPED
  ) {
    campaignAutomationService.releaseDailyCapacity(campaign.id, automationSettings.timezone)
    if (input.triggeredBy === 'manual') {
      throw new AppError(
        "Today's automation run already exists for this campaign. Duplicate Run Now is blocked.",
        { code: 'duplicate_automation_run', status: 409 },
      )
    }
    return toSummary(
      createSkippedJob({
        campaign,
        scheduledFor: input.scheduledFor,
        skipReason: 'DUPLICATE_JOB',
        triggeredBy: input.triggeredBy,
        message: 'Idempotent: automation run already exists for this period.',
      }),
      'Duplicate automation run prevented.',
    )
  }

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
    campaignAutomationService.releaseDailyCapacity(campaign.id, automationSettings.timezone)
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

  const automationRun = campaignAutomationService.createRun({
    campaign,
    scheduleId,
    runDate,
    requestedLeads: limit,
    triggeredBy: input.triggeredBy,
    scheduleJobId: scheduleJob.id,
  })
  campaignAutomationService.markRun(automationRun, {
    status: AUTOMATION_RUN_STATUSES.RUNNING,
    startedAt: now,
    scheduleJobId: scheduleJob.id,
  })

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
      { scheduleJobId: scheduleJob.id, scheduledFor: input.scheduledFor, automationRunId: automationRun.id },
    )
    audit(
      { user: { id: input.actorUserId }, tenant: { id: campaign.tenantId } },
      AUDIT_ACTIONS.AUTOMATION_RUN_STARTED,
      campaign,
      { automationRunId: automationRun.id, runDate },
    )

    // Apply rotation plan note into request via existing discovery (uses campaign targeting).
    // Strategy is recorded for audit; discovery still uses campaign targeting snapshot.
    const runIndex = discoveryStrategyService.runIndexForCampaign(
      campaign.id,
      campaign.timezone,
    )
    const planNote = discoveryStrategyService.buildQueryPlan(campaign, runIndex)

    const discoveryStage = campaignAutomationService.startStage(
      automationRun.id,
      AUTOMATION_STAGES.DISCOVERY,
      limit,
    )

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

    campaignAutomationService.completeStage(discoveryStage, {
      status:
        discoveryJob.status === 'failed'
          ? STAGE_STATUSES.FAILED
          : discoveryJob.status === 'partial'
            ? STAGE_STATUSES.PARTIAL
            : STAGE_STATUSES.COMPLETED,
      outputCount: discoveryJob.totalFetched,
      errorCount: discoveryJob.status === 'failed' ? 1 : 0,
      errorMessage: discoveryJob.errorMessage,
    })

    const normStage = campaignAutomationService.startStage(
      automationRun.id,
      AUTOMATION_STAGES.NORMALIZATION,
      discoveryJob.totalFetched,
    )
    campaignAutomationService.completeStage(normStage, {
      status: STAGE_STATUSES.COMPLETED,
      outputCount: discoveryJob.totalNormalized,
    })
    const dedupeStage = campaignAutomationService.startStage(
      automationRun.id,
      AUTOMATION_STAGES.DEDUPLICATION,
      discoveryJob.totalNormalized,
    )
    campaignAutomationService.completeStage(dedupeStage, {
      status: STAGE_STATUSES.COMPLETED,
      outputCount: discoveryJob.totalNewLeads,
      errorCount: discoveryJob.totalDuplicates,
    })

    // Collect new leads from this discovery job
    let newLeads = seedData.leads.filter((l) => l.discoveryJobId === discoveryJob.id)
    newLeads = newLeads.filter((l) => !campaignAutomationService.isExcluded(campaign.id, l))
    newLeads = newLeads.filter(
      (l) => !campaignAutomationService.wasDeliveredToCampaign(campaign.id, l.id),
    )

    // Verification → Qualification → Delivery pipeline
    let verified = 0
    let qualified = 0
    let rejected = 0
    let delivered = 0
    let failedLeads = 0
    const qualityScores: number[] = []

    const verifyStage = campaignAutomationService.startStage(
      automationRun.id,
      AUTOMATION_STAGES.VERIFICATION,
      newLeads.length,
    )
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
        failedLeads += 1
      }
    }
    campaignAutomationService.completeStage(verifyStage, {
      status: failedLeads > 0 && verified > 0 ? STAGE_STATUSES.PARTIAL : STAGE_STATUSES.COMPLETED,
      outputCount: verified,
      errorCount: failedLeads,
    })

    const qualStage = campaignAutomationService.startStage(
      automationRun.id,
      AUTOMATION_STAGES.QUALIFICATION,
      newLeads.length,
    )
    let qualErrors = 0
    for (const lead of newLeads) {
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
        qualErrors += 1
      }
    }
    campaignAutomationService.completeStage(qualStage, {
      status: qualErrors > 0 && qualified > 0 ? STAGE_STATUSES.PARTIAL : STAGE_STATUSES.COMPLETED,
      outputCount: qualified,
      errorCount: qualErrors,
    })

    const deliveryStage = campaignAutomationService.startStage(
      automationRun.id,
      AUTOMATION_STAGES.DELIVERY,
      newLeads.length,
    )
    const sorted = campaignAutomationService.sortForDelivery(
      newLeads.map((l) => seedData.leads.find((x) => x.id === l.id)!).filter(Boolean),
      automationSettings.qualityMode,
    )
    const deliveryCap = Math.min(limit, automationSettings.dailyLeadTarget, capacity.reserved)
    for (const lead of sorted) {
      if (delivered >= deliveryCap) break
      try {
        await withActorToken(input.actorUserId, async () => {
          const refreshed = seedData.leads.find((l) => l.id === lead.id)
          if (!refreshed) return
          if (campaignAutomationService.isExcluded(campaign.id, refreshed)) return
          if (!campaignAutomationService.passesQualityGate(refreshed, automationSettings)) return
          if (!deliveryPolicyService.canDeliver(refreshed) && automationSettings.requireVerification) {
            return
          }
          if (automationSettings.deliveryMode === 'REVIEW_FIRST') {
            await leadDeliveryService.queueForReview(lead.id, {
              scheduleJobId: scheduleJob.id,
              automationRunId: automationRun.id,
            })
          } else {
            await leadDeliveryService.deliverLead(lead.id, {
              scheduleJobId: scheduleJob.id,
              automationRunId: automationRun.id,
            })
          }
          delivered += 1
        })
      } catch {
        failedLeads += 1
      }
    }
    campaignAutomationService.completeStage(deliveryStage, {
      status: STAGE_STATUSES.COMPLETED,
      outputCount: delivered,
      errorCount: failedLeads,
    })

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
    const partial =
      discoveryJob.status === 'partial' ||
      (discoveryJob.totalFetched > 0 && newLeads.length < discoveryJob.totalNormalized) ||
      (failedLeads > 0 && delivered > 0)
    scheduleJob.status =
      discoveryJob.status === 'failed' && delivered === 0
        ? 'failed'
        : partial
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
      newLeads: delivered,
      verified,
      qualified,
      rejected,
      creditsUsed,
      averageQualityScore: avgQuality,
    })

    campaignAutomationService.markRun(automationRun, {
      status:
        scheduleJob.status === 'failed'
          ? AUTOMATION_RUN_STATUSES.FAILED
          : scheduleJob.status === 'partial'
            ? AUTOMATION_RUN_STATUSES.PARTIAL
            : AUTOMATION_RUN_STATUSES.COMPLETED,
      discoveredLeads: discoveryJob.totalFetched,
      duplicateLeads: discoveryJob.totalDuplicates,
      verifiedLeads: verified,
      qualifiedLeads: qualified,
      deliveredLeads: delivered,
      failedLeads,
      completedAt: scheduleJob.completedAt,
      errorMessage: scheduleJob.errorMessage,
    })

    const notifyStage = campaignAutomationService.startStage(
      automationRun.id,
      AUTOMATION_STAGES.NOTIFICATION,
      1,
    )
    if (automationSettings.notificationEnabled) {
      await notificationService.notifyAutomationCompleted({
        tenantId: campaign.tenantId,
        userId: input.actorUserId,
        campaignId: campaign.id,
        campaignName: campaign.name,
        discovered: discoveryJob.totalFetched,
        verified,
        qualified,
        delivered,
        emailDigest: automationSettings.emailDigestEnabled,
      })
    }
    campaignAutomationService.completeStage(notifyStage, {
      status: STAGE_STATUSES.COMPLETED,
      outputCount: 1,
    })
    await notificationService.maybeNotifyLowCredits(campaign.tenantId, input.actorUserId)

    audit(
      { user: { id: input.actorUserId }, tenant: { id: campaign.tenantId } },
      AUDIT_ACTIONS.AUTOMATION_RUN_COMPLETED,
      campaign,
      { automationRunId: automationRun.id, delivered },
    )
    audit(
      { user: { id: input.actorUserId }, tenant: { id: campaign.tenantId } },
      AUDIT_ACTIONS.AUTOMATION_DELIVERY_COMPLETED,
      campaign,
      { delivered },
    )

    campaignAutomationService.releaseDailyCapacity(campaign.id, automationSettings.timezone)
    void planNote

    const availabilityMsg =
      delivered === 0
        ? discoveryJob.totalFetched === 0
          ? 'No matching records were found for this targeting.'
          : 'Only 0 leads met your current targeting and quality criteria today.'
        : delivered < automationSettings.dailyLeadTarget
          ? `Only ${delivered} leads met your current targeting and quality criteria today.`
          : `${delivered} suitable leads found today.`

    return toSummary(scheduleJob, availabilityMsg)
  } catch (error) {
    await releaseScheduleCredits(reservationId)
    campaignAutomationService.releaseDailyCapacity(campaign.id, automationSettings.timezone)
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
    campaignAutomationService.markRun(automationRun, {
      status: AUTOMATION_RUN_STATUSES.FAILED,
      completedAt: scheduleJob.completedAt,
      errorMessage: message,
    })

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
      action: AUDIT_ACTIONS.AUTOMATION_RUN_FAILED,
      entityType: 'automation_run',
      entityId: automationRun.id,
      metadata: { code, message },
      timestamp: scheduleJob.completedAt,
      ipAddress: null,
    })

    await notificationService.notifyAutomationFailed({
      tenantId: campaign.tenantId,
      userId: input.actorUserId,
      campaignId: campaign.id,
      campaignName: campaign.name,
      message,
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
    const due = seedData.campaigns
      .filter((c) => {
        defaultScheduleFields(c)
        const settings = campaignAutomationService.ensureDefaults(c)
        return (
          settings.enabled &&
          c.scheduleEnabled &&
          c.status === 'active' &&
          c.nextRunAt != null &&
          new Date(c.nextRunAt).getTime() <= now.getTime()
        )
      })
      .sort((a, b) => {
        const wa = campaignAutomationService.priorityWeight(a.priority)
        const wb = campaignAutomationService.priorityWeight(b.priority)
        if (wb !== wa) return wb - wa
        return (a.nextRunAt ?? '').localeCompare(b.nextRunAt ?? '')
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
        const settings = campaignAutomationService.ensureDefaults(campaign)
        const scheduledFor = campaign.nextRunAt
        const missedMs = now.getTime() - new Date(scheduledFor).getTime()
        // Missed window (> 2h): mark MISSED, optional single catch-up, never multi-day backfill
        if (missedMs > 2 * 60 * 60 * 1000) {
          const runDate = dateKeyInTimezone(new Date(scheduledFor), settings.timezone)
          const run = campaignAutomationService.createRun({
            campaign,
            scheduleId: campaign.id,
            runDate,
            requestedLeads: 0,
            triggeredBy: 'scheduler',
          })
          if (run.status === AUTOMATION_RUN_STATUSES.QUEUED) {
            campaignAutomationService.markRun(run, {
              status: AUTOMATION_RUN_STATUSES.MISSED,
              completedAt: now.toISOString(),
              errorMessage: 'Scheduled time missed — server unavailable or delayed.',
            })
          }
          if (!settings.catchUpMissedRun) {
            campaign.nextRunAt = calculateNextRunAt({
              timezone: campaign.timezone,
              preferredRunTime: campaign.preferredRunTime,
              daysOfWeek: campaign.daysOfWeek,
              frequency: campaign.targeting.discoveryFrequency,
              from: now,
            })
            campaign.updatedAt = now.toISOString()
            return createSkippedJob({
              campaign,
              scheduledFor,
              skipReason: 'SCHEDULE_DISABLED',
              triggeredBy: 'scheduler',
              message: 'Missed run marked; catch-up disabled.',
            })
          }
          // Single safe catch-up for current slot only
        }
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
    campaignAutomationService.resetCapacity()
  },

  /** Prompt 13 aliases */
  scheduleCampaign(campaignId: string) {
    return this.registerCampaign(campaignId)
  },
  pauseCampaign(campaignId: string) {
    return this.pauseSchedule(campaignId)
  },
  resumeCampaign(campaignId: string) {
    return this.resumeSchedule(campaignId)
  },
  async cancelCampaign(campaignId: string) {
    const campaign = await this.pauseSchedule(campaignId)
    const settings = campaignAutomationService.ensureDefaults(campaign)
    settings.enabled = false
    settings.updatedAt = new Date().toISOString()
    return campaign
  },
  runDueCampaigns(now?: Date) {
    return this.executeDueCampaigns(now)
  },
  getNextRun(campaignId: string): string | null {
    const campaign = seedData.campaigns.find((c) => c.id === campaignId)
    return campaign?.nextRunAt ?? null
  },
}
