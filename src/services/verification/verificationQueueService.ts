import type {
  Lead,
  LeadDataFreshness,
  LeadVerificationEvidence,
  LeadVerificationHistory,
  LeadVerificationJob,
  LeadVerificationRecord,
  LeadVerificationResult,
  LeadVerificationSignal,
  VerificationBatchJob,
  VerificationProfileId,
} from '@/types'
import { AUDIT_ACTIONS } from '@/types'
import { seedData } from '@/data/seed'
import { AppError } from '@/lib/errors'
import {
  delay,
  requireAuthContext,
  requirePermission,
  requireTenantBusiness,
  requireActiveTenantOperational,
} from '@/services/session/context'
import {
  allProfileChecks,
  classifyFreshness,
  getVerificationProfile,
  verificationAdminConfig,
} from '@/config/verification'
import { MockVerificationProvider, ProviderUnavailableError } from './mock'
import { verificationRuleEngine } from './verificationRuleEngine'
import { verificationRateLimiter } from './verificationRateLimiter'
import { verificationCreditService } from './verificationCreditService'
import { runAllChecks } from './checks'
import { trustScoreService } from './trustScoreService'
import { outcomesToSignals } from './signalMapper'
import { verificationPolicyService } from './verificationPolicyService'
import { notificationService } from '@/services/notifications/notificationService'
import { verificationProviderRegistry } from './verificationProviderRegistry'
import { permissionService } from '@/services/permissions/permissionService'

function ensureArrays() {
  if (!seedData.leadVerificationJobs) seedData.leadVerificationJobs = []
  if (!seedData.leadVerificationEvidence) seedData.leadVerificationEvidence = []
  if (!seedData.leadVerificationHistory) seedData.leadVerificationHistory = []
  if (!seedData.leadDataFreshness) seedData.leadDataFreshness = []
  if (!seedData.leadVerificationResults) seedData.leadVerificationResults = []
  if (!seedData.verificationQueue) seedData.verificationQueue = []
  if (!seedData.leadDuplicates) seedData.leadDuplicates = []
  if (!seedData.leadSourceRecords) seedData.leadSourceRecords = []
  if (!seedData.leadVerifications) seedData.leadVerifications = []
  if (!seedData.leadVerificationSignals) seedData.leadVerificationSignals = []
  if (!seedData.verificationBatchJobs) seedData.verificationBatchJobs = []
}

function requireLead(ctx: { tenant: { id: string } }, leadId: string): Lead {
  const lead = seedData.leads.find((l) => l.id === leadId)
  if (!lead || lead.tenantId !== ctx.tenant.id) {
    throw new AppError('Lead not found', { code: 'not_found', status: 404 })
  }
  return lead
}

function upsertFreshness(lead: Lead, verifiedAt: string | null) {
  ensureArrays()
  const days = verificationAdminConfig.freshnessDays.business
  const next =
    verifiedAt != null
      ? new Date(new Date(verifiedAt).getTime() + days * 24 * 60 * 60 * 1000).toISOString()
      : null
  const daysSince = verifiedAt
    ? Math.floor((Date.now() - new Date(lead.createdAt).getTime()) / 86400000)
    : null
  const freshnessStatus = classifyFreshness(daysSince)
  lead.freshnessStatus = freshnessStatus

  const existing = seedData.leadDataFreshness.find((f) => f.leadId === lead.id)
  if (existing) {
    existing.lastDiscoveredAt = existing.lastDiscoveredAt ?? lead.createdAt
    existing.firstSeenAt = existing.firstSeenAt ?? lead.createdAt
    existing.lastSeenAt = verifiedAt ?? existing.lastSeenAt ?? lead.updatedAt
    existing.lastVerifiedAt = verifiedAt ?? existing.lastVerifiedAt
    existing.nextVerificationAt = next
    existing.freshnessStatus = freshnessStatus
    return existing
  }
  const row: LeadDataFreshness = {
    leadId: lead.id,
    tenantId: lead.tenantId,
    lastDiscoveredAt: lead.createdAt,
    lastVerifiedAt: verifiedAt,
    nextVerificationAt: next,
    firstSeenAt: lead.createdAt,
    lastSeenAt: verifiedAt ?? lead.updatedAt,
    freshnessStatus,
  }
  seedData.leadDataFreshness.unshift(row)
  return row
}

const provider = new MockVerificationProvider()

async function processJobInternal(job: LeadVerificationJob): Promise<LeadVerificationResult> {
  ensureArrays()
  // Ensure registry is warm (no secrets exposed)
  verificationProviderRegistry.list()

  const lead = seedData.leads.find((l) => l.id === job.leadId)
  if (!lead || lead.tenantId !== job.tenantId) {
    throw new AppError('Lead not found', { code: 'not_found', status: 404 })
  }
  const campaign = seedData.campaigns.find((c) => c.id === job.campaignId)
  if (!campaign || campaign.tenantId !== job.tenantId) {
    throw new AppError('Campaign not found', { code: 'not_found', status: 404 })
  }

  job.status = 'running'
  job.startedAt = new Date().toISOString()
  job.updatedAt = job.startedAt
  lead.verificationStatus = 'in_progress'
  lead.updatedAt = job.startedAt

  const expiresAt = new Date(
    Date.now() + verificationAdminConfig.verificationExpiryDays * 86400000,
  ).toISOString()

  const verificationRecord: LeadVerificationRecord = {
    id: `lvrec_${crypto.randomUUID()}`,
    tenantId: lead.tenantId,
    businessId: lead.businessId,
    leadId: lead.id,
    campaignId: lead.campaignId,
    status: 'in_progress',
    verificationScore: null,
    trustScore: null,
    startedAt: job.startedAt,
    completedAt: null,
    expiresAt,
    failureReason: null,
    jobId: job.id,
    profileId: job.profileId,
    createdAt: job.startedAt,
    updatedAt: job.startedAt,
  }
  seedData.leadVerifications.unshift(verificationRecord)

  const profile = getVerificationProfile(job.profileId)
  const checkTypes = allProfileChecks(profile)
  const sourceRecord =
    seedData.leadSourceRecords.find((s) => s.leadId === lead.id) ?? null
  const duplicates = seedData.leadDuplicates.filter(
    (d) => d.tenantId === lead.tenantId && (d.leadId === lead.id || d.duplicateLeadId === lead.id),
  )

  let providerUnavailable = false
  let outcomes
  try {
    outcomes = provider.collectEvidence
      ? await provider.collectEvidence({
          lead,
          campaign,
          sourceRecord,
          duplicates,
          checkTypes,
        })
      : runAllChecks({ lead, campaign, sourceRecord, duplicates, checkTypes })
  } catch (error) {
    if (error instanceof ProviderUnavailableError) {
      providerUnavailable = true
      outcomes = runAllChecks({ lead, campaign, sourceRecord, duplicates, checkTypes })
    } else {
      job.status = 'failed'
      job.errorMessage = error instanceof Error ? error.message : 'Verification failed'
      job.completedAt = new Date().toISOString()
      job.updatedAt = job.completedAt
      lead.verificationStatus = 'unverifiable'
      lead.updatedAt = job.completedAt
      verificationRecord.status = 'unverifiable'
      verificationRecord.failureReason = job.errorMessage
      verificationRecord.completedAt = job.completedAt
      verificationRecord.updatedAt = job.completedAt
      throw error
    }
  }

  const policy = verificationPolicyService.resolvePolicy({
    tenantId: lead.tenantId,
    businessId: lead.businessId,
    campaignId: lead.campaignId,
  })

  const daysSince = Math.floor((Date.now() - new Date(lead.createdAt).getTime()) / 86400000)
  const freshnessScore = trustScoreService.freshnessScoreFromDays(daysSince)

  // Preliminary signals for policy gate
  const draftSignals = outcomesToSignals({
    verificationId: verificationRecord.id,
    outcomes,
    lead,
    expiresAt,
  })

  const evaluation = verificationRuleEngine.evaluateLead({
    leadId: lead.id,
    tenantId: lead.tenantId,
    jobId: job.id,
    outcomes,
    profileId: job.profileId,
    providerUnavailable,
    sourceProvider: lead.sourceProvider,
    freshnessScore,
    requiredSignals: policy.requiredSignals,
    minimumScore: policy.minimumScore,
    signals: draftSignals,
  })

  seedData.leadVerificationEvidence = seedData.leadVerificationEvidence.filter(
    (e) => e.verificationJobId !== job.id,
  )
  seedData.leadVerificationEvidence.unshift(...evaluation.evidence)

  seedData.leadVerificationSignals = seedData.leadVerificationSignals.filter(
    (s) => s.verificationId !== verificationRecord.id,
  )
  seedData.leadVerificationSignals.unshift(...draftSignals)

  job.checksCompleted = outcomes.length
  job.checksPassed = evaluation.passedChecks.length
  job.checksFailed = evaluation.failedChecks.length
  job.checksUnknown = evaluation.unknownChecks.length
  job.status = 'completed'
  job.completedAt = new Date().toISOString()
  job.updatedAt = job.completedAt
  job.errorMessage = providerUnavailable ? 'Verification provider unavailable' : null

  lead.verificationStatus = evaluation.status
  lead.trustScore = evaluation.trustScore ?? null
  lead.duplicateRisk = evaluation.trustBreakdown?.duplicateRisk ?? null
  lead.lastVerifiedAt =
    evaluation.status === 'verified' || evaluation.status === 'partially_verified'
      ? job.completedAt
      : lead.lastVerifiedAt ?? null
  lead.verificationExpiresAt = expiresAt
  lead.updatedAt = job.completedAt
  if (evaluation.status === 'verified') {
    lead.status = lead.status === 'discovered' || lead.status === 'new' ? 'in_review' : lead.status
  }

  verificationRecord.status = evaluation.status
  verificationRecord.verificationScore = evaluation.confidenceScore
  verificationRecord.trustScore = evaluation.trustScore ?? null
  verificationRecord.completedAt = job.completedAt
  verificationRecord.updatedAt = job.completedAt
  verificationRecord.failureReason =
    evaluation.status === 'failed' ? evaluation.explanation.slice(0, 200) : null

  const result: LeadVerificationResult = {
    leadId: lead.id,
    jobId: job.id,
    status: evaluation.status,
    verifiedAt:
      evaluation.status === 'verified' || evaluation.status === 'partially_verified'
        ? job.completedAt
        : null,
    expiresAt,
    passedChecks: evaluation.passedChecks,
    failedChecks: evaluation.failedChecks,
    unknownChecks: evaluation.unknownChecks,
    verificationProfile: job.profileId,
    explanation: evaluation.explanation,
    evidenceCount: evaluation.evidence.length,
    confidenceScore: evaluation.confidenceScore,
    trustScore: evaluation.trustScore ?? null,
    trustBreakdown: evaluation.trustBreakdown ?? null,
    verificationRecordId: verificationRecord.id,
    duplicateRisk: evaluation.trustBreakdown?.duplicateRisk ?? null,
    freshnessStatus: classifyFreshness(daysSince),
  }

  seedData.leadVerificationResults = seedData.leadVerificationResults.filter(
    (r) => r.leadId !== lead.id,
  )
  seedData.leadVerificationResults.unshift(result)

  const history: LeadVerificationHistory = {
    id: `lvh_${crypto.randomUUID()}`,
    leadId: lead.id,
    tenantId: lead.tenantId,
    jobId: job.id,
    status: evaluation.status,
    score: evaluation.trustScore ?? evaluation.confidenceScore,
    profile: job.profileId,
    explanation: evaluation.explanation,
    createdAt: job.completedAt,
  }
  seedData.leadVerificationHistory.unshift(history)

  upsertFreshness(lead, result.verifiedAt)

  const queueItem = seedData.verificationQueue.find(
    (q) => q.leadId === lead.id && q.status !== 'completed',
  )
  if (queueItem) {
    queueItem.status = 'completed'
  }

  return result
}

export const verificationQueueService = {
  async startVerification(
    leadId: string,
    options?: { profileId?: VerificationProfileId },
  ): Promise<LeadVerificationJob> {
    return this.enqueueLead(leadId, options)
  },

  async enqueueLead(
    leadId: string,
    options?: { profileId?: VerificationProfileId },
  ): Promise<LeadVerificationJob> {
    await delay(30)
    ensureArrays()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'lead.verify')
    requireActiveTenantOperational(ctx)
    const lead = requireLead(ctx, leadId)
    requireTenantBusiness(ctx, lead.businessId, { allowArchived: true })

    const credit = await verificationCreditService.canVerify(ctx.tenant.id, 1)
    if (!credit.allowed) {
      throw new AppError(credit.reason ?? 'Insufficient lead credits.', {
        code: 'insufficient_credits',
        status: 402,
      })
    }

    const limit = verificationRateLimiter.tryAcquire({
      userId: ctx.user.id,
      tenantId: ctx.tenant.id,
      leadId: lead.id,
      userLimitPerMinute: verificationAdminConfig.userRateLimitPerMinute,
      tenantLimitPerMinute: verificationAdminConfig.tenantRateLimitPerMinute,
      maxConcurrency: verificationAdminConfig.concurrency,
    })
    if (!limit.ok) {
      throw new AppError(limit.reason, { code: 'rate_limited', status: 429 })
    }

    const reservationId = `vres_${crypto.randomUUID()}`
    try {
      await verificationCreditService.reserveCredits({
        tenantId: ctx.tenant.id,
        reservationId,
        leadCount: 1,
        referenceId: lead.id,
      })
    } catch {
      verificationRateLimiter.release(lead.id)
      throw new AppError('Insufficient lead credits.', {
        code: 'insufficient_credits',
        status: 402,
      })
    }

    const now = new Date().toISOString()
    const job: LeadVerificationJob = {
      id: `lvj_${crypto.randomUUID()}`,
      tenantId: ctx.tenant.id,
      businessId: lead.businessId,
      campaignId: lead.campaignId,
      leadId: lead.id,
      status: 'queued',
      profileId: options?.profileId ?? verificationAdminConfig.defaultProfileId,
      requestedBy: ctx.user.id,
      startedAt: null,
      completedAt: null,
      checksCompleted: 0,
      checksPassed: 0,
      checksFailed: 0,
      checksUnknown: 0,
      retryCount: 0,
      errorMessage: null,
      createdAt: now,
      updatedAt: now,
    }
    seedData.leadVerificationJobs.unshift(job)

    const existingQueue = seedData.verificationQueue.find(
      (q) => q.leadId === lead.id && q.status === 'pending',
    )
    if (!existingQueue) {
      seedData.verificationQueue.unshift({
        id: `vq_${crypto.randomUUID()}`,
        leadId: lead.id,
        tenantId: lead.tenantId,
        status: 'queued',
        createdAt: now,
      })
    } else {
      existingQueue.status = 'queued'
    }

    seedData.auditLogs.unshift({
      id: `audit_${crypto.randomUUID()}`,
      userId: ctx.user.id,
      tenantId: ctx.tenant.id,
      businessId: lead.businessId,
      action: AUDIT_ACTIONS.LEAD_VERIFICATION_STARTED,
      entityType: 'lead_verification_job',
      entityId: job.id,
      metadata: { leadId: lead.id, profileId: job.profileId },
      timestamp: now,
      ipAddress: null,
    })

    try {
      const result = await processJobInternal(job)
      await verificationCreditService.consumeCredits(reservationId)
      seedData.auditLogs.unshift({
        id: `audit_${crypto.randomUUID()}`,
        userId: ctx.user.id,
        tenantId: ctx.tenant.id,
        businessId: lead.businessId,
        action: AUDIT_ACTIONS.LEAD_VERIFICATION_COMPLETED,
        entityType: 'lead_verification_job',
        entityId: job.id,
        metadata: {
          status: result.status,
          confidenceScore: result.confidenceScore,
          trustScore: result.trustScore,
        },
        timestamp: new Date().toISOString(),
        ipAddress: null,
      })
      return job
    } catch (error) {
      await verificationCreditService.releaseCredits(reservationId)
      seedData.auditLogs.unshift({
        id: `audit_${crypto.randomUUID()}`,
        userId: ctx.user.id,
        tenantId: ctx.tenant.id,
        businessId: lead.businessId,
        action: AUDIT_ACTIONS.LEAD_VERIFICATION_FAILED,
        entityType: 'lead_verification_job',
        entityId: job.id,
        metadata: { error: error instanceof Error ? error.message : 'failed' },
        timestamp: new Date().toISOString(),
        ipAddress: null,
      })
      throw error
    } finally {
      verificationRateLimiter.release(lead.id)
    }
  },

  async enqueueCampaign(
    campaignId: string,
    options?: { profileId?: VerificationProfileId; limit?: number },
  ): Promise<LeadVerificationJob[]> {
    await delay(40)
    const ctx = requireAuthContext()
    requirePermission(ctx, 'lead.verify')
    const campaign = seedData.campaigns.find((c) => c.id === campaignId)
    if (!campaign || campaign.tenantId !== ctx.tenant.id) {
      throw new AppError('Campaign not found', { code: 'not_found', status: 404 })
    }
    const pending = seedData.leads
      .filter(
        (l) =>
          l.campaignId === campaignId &&
          l.tenantId === ctx.tenant.id &&
          (l.verificationStatus === 'pending' ||
            l.verificationStatus === 'unverifiable' ||
            l.verificationStatus === 'unavailable' ||
            l.verificationStatus === 'expired'),
      )
      .slice(0, options?.limit ?? 50)

    return this.verifyBulk({
      leadIds: pending.map((l) => l.id),
      profileId: options?.profileId,
      campaignId,
      businessId: campaign.businessId,
    }).then((batch) =>
      seedData.leadVerificationJobs.filter((j) => batch.jobIds.includes(j.id)),
    )
  },

  async enqueueSelected(
    leadIds: string[],
    options?: { profileId?: VerificationProfileId },
  ): Promise<LeadVerificationJob[]> {
    await delay(40)
    const batch = await this.verifyBulk({ leadIds, profileId: options?.profileId })
    return seedData.leadVerificationJobs.filter((j) => batch.jobIds.includes(j.id))
  },

  /** Verify One / Selected / Campaign — async batch with progress */
  async verifyBulk(input: {
    leadIds: string[]
    profileId?: VerificationProfileId
    campaignId?: string | null
    businessId?: string | null
  }): Promise<VerificationBatchJob> {
    await delay(20)
    ensureArrays()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'lead.verify')
    requireActiveTenantOperational(ctx)
    const unique = [...new Set(input.leadIds)].slice(0, 100)
    const authz = permissionService.authorizeBulkLeadIds(unique)
    if (authz.denied.length > 0) {
      throw new AppError('One or more leads are unavailable', {
        code: 'not_found',
        status: 404,
      })
    }

    const credit = await verificationCreditService.canVerify(ctx.tenant.id, unique.length || 1)
    if (!credit.allowed) {
      throw new AppError(credit.reason ?? 'Insufficient lead credits.', {
        code: 'insufficient_credits',
        status: 402,
      })
    }

    const now = new Date().toISOString()
    const batch: VerificationBatchJob = {
      id: `vbj_${crypto.randomUUID()}`,
      tenantId: ctx.tenant.id,
      businessId: input.businessId ?? null,
      campaignId: input.campaignId ?? null,
      requestedCount: unique.length,
      processedCount: 0,
      verifiedCount: 0,
      partiallyVerifiedCount: 0,
      failedCount: 0,
      status: 'queued',
      startedAt: null,
      completedAt: null,
      createdAt: now,
      requestedBy: ctx.user.id,
      leadIds: unique,
      jobIds: [],
      errorMessage: null,
    }
    seedData.verificationBatchJobs.unshift(batch)

    batch.status = 'running'
    batch.startedAt = new Date().toISOString()

    const concurrency = verificationAdminConfig.concurrency
    for (let i = 0; i < unique.length; i += concurrency) {
      const slice = unique.slice(i, i + concurrency)
      const results = await Promise.all(
        slice.map(async (id) => {
          try {
            const job = await this.enqueueLead(id, { profileId: input.profileId })
            return { job, error: null as Error | null }
          } catch (error) {
            return { job: null, error: error instanceof Error ? error : new Error('failed') }
          }
        }),
      )
      for (const r of results) {
        batch.processedCount += 1
        if (r.job) {
          batch.jobIds.push(r.job.id)
          const lead = seedData.leads.find((l) => l.id === r.job!.leadId)
          if (lead?.verificationStatus === 'verified') batch.verifiedCount += 1
          else if (lead?.verificationStatus === 'partially_verified')
            batch.partiallyVerifiedCount += 1
          else if (lead?.verificationStatus === 'failed') batch.failedCount += 1
        } else {
          batch.failedCount += 1
        }
      }
    }

    batch.completedAt = new Date().toISOString()
    if (batch.failedCount === 0) batch.status = 'completed'
    else if (batch.verifiedCount + batch.partiallyVerifiedCount > 0) batch.status = 'partial'
    else batch.status = 'failed'

    // Notification — never claim "genuine"
    try {
      await notificationService.create({
        tenantId: ctx.tenant.id,
        userId: ctx.user.id,
        type: 'verification_completed',
        title: 'Verification completed',
        body: `${batch.processedCount} leads processed · ${batch.verifiedCount} verified · ${batch.partiallyVerifiedCount} partially verified · ${batch.failedCount} failed`,
        href: '/app/verification',
        metadata: { batchId: batch.id },
      })
    } catch {
      /* non-fatal */
    }

    return batch
  },

  async getBatchJob(jobId: string): Promise<VerificationBatchJob> {
    await delay(10)
    ensureArrays()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'lead.view')
    const job = seedData.verificationBatchJobs.find((j) => j.id === jobId)
    if (!job || job.tenantId !== ctx.tenant.id) {
      throw new AppError('Verification batch not found', { code: 'not_found', status: 404 })
    }
    return job
  },

  async listBatchJobs(): Promise<VerificationBatchJob[]> {
    await delay(10)
    ensureArrays()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'lead.view')
    return seedData.verificationBatchJobs.filter((j) => j.tenantId === ctx.tenant.id)
  },

  async processJob(jobId: string): Promise<LeadVerificationResult> {
    await delay(20)
    ensureArrays()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'lead.verify')
    const job = seedData.leadVerificationJobs.find((j) => j.id === jobId)
    if (!job || job.tenantId !== ctx.tenant.id) {
      throw new AppError('Verification job not found', { code: 'not_found', status: 404 })
    }
    return processJobInternal(job)
  },

  async retryJob(jobId: string): Promise<LeadVerificationJob> {
    await delay(20)
    ensureArrays()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'lead.verify')
    const previous = seedData.leadVerificationJobs.find((j) => j.id === jobId)
    if (!previous || previous.tenantId !== ctx.tenant.id) {
      throw new AppError('Verification job not found', { code: 'not_found', status: 404 })
    }
    // Only temporary failures are retryable
    const msg = (previous.errorMessage ?? '').toLowerCase()
    const temporary =
      msg.includes('timeout') ||
      msg.includes('rate') ||
      msg.includes('temporarily') ||
      msg.includes('unavailable') ||
      previous.status === 'failed'
    if (!temporary && previous.status === 'completed') {
      throw new AppError('Completed jobs with invalid data are not retried.', {
        code: 'validation_failed',
        status: 400,
      })
    }
    if (previous.retryCount >= verificationAdminConfig.maxRetries) {
      const lead = requireLead(ctx, previous.leadId)
      lead.verificationStatus = 'unverifiable'
      lead.updatedAt = new Date().toISOString()
      throw new AppError(
        'Maximum verification retries reached. Status set to Unverifiable.',
        { code: 'max_retries', status: 400 },
      )
    }
    const job = await this.enqueueLead(previous.leadId, { profileId: previous.profileId })
    job.retryCount = previous.retryCount + 1
    return job
  },

  async reverifyLead(leadId: string): Promise<LeadVerificationJob> {
    await delay(10)
    const ctx = requireAuthContext()
    requirePermission(ctx, 'lead.verify')
    const lead = requireLead(ctx, leadId)
    seedData.auditLogs.unshift({
      id: `audit_${crypto.randomUUID()}`,
      userId: ctx.user.id,
      tenantId: ctx.tenant.id,
      businessId: lead.businessId,
      action: AUDIT_ACTIONS.LEAD_VERIFICATION_REVERIFIED,
      entityType: 'lead',
      entityId: lead.id,
      metadata: {},
      timestamp: new Date().toISOString(),
      ipAddress: null,
    })
    // Preserve history — enqueue creates a new job + history row
    return this.enqueueLead(leadId)
  },

  /** Mark expired verifications without deleting leads */
  async expireStaleVerifications(tenantId?: string): Promise<number> {
    ensureArrays()
    const now = Date.now()
    let count = 0
    for (const lead of seedData.leads) {
      if (tenantId && lead.tenantId !== tenantId) continue
      if (!lead.verificationExpiresAt) continue
      if (
        lead.verificationStatus !== 'verified' &&
        lead.verificationStatus !== 'partially_verified'
      ) {
        continue
      }
      if (new Date(lead.verificationExpiresAt).getTime() > now) continue
      lead.verificationStatus = 'expired'
      lead.updatedAt = new Date().toISOString()
      count += 1
      seedData.leadVerificationHistory.unshift({
        id: `lvh_${crypto.randomUUID()}`,
        leadId: lead.id,
        tenantId: lead.tenantId,
        jobId: 'expired',
        status: 'expired',
        score: lead.trustScore ?? null,
        profile: verificationAdminConfig.defaultProfileId,
        explanation: 'Verification evidence expired — re-verification recommended.',
        createdAt: lead.updatedAt,
      })
      seedData.auditLogs.unshift({
        id: `audit_${crypto.randomUUID()}`,
        userId: null,
        tenantId: lead.tenantId,
        businessId: lead.businessId,
        action: AUDIT_ACTIONS.LEAD_VERIFICATION_EXPIRED,
        entityType: 'lead',
        entityId: lead.id,
        metadata: {},
        timestamp: lead.updatedAt,
        ipAddress: null,
      })
    }
    return count
  },

  async getJob(jobId: string): Promise<LeadVerificationJob> {
    await delay(10)
    ensureArrays()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'lead.view')
    const job = seedData.leadVerificationJobs.find((j) => j.id === jobId)
    if (!job || job.tenantId !== ctx.tenant.id) {
      throw new AppError('Verification job not found', { code: 'not_found', status: 404 })
    }
    return job
  },

  async getResult(leadId: string): Promise<LeadVerificationResult | null> {
    await delay(10)
    ensureArrays()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'lead.view')
    requireLead(ctx, leadId)
    return seedData.leadVerificationResults.find((r) => r.leadId === leadId) ?? null
  },

  async getVerification(leadId: string): Promise<LeadVerificationRecord | null> {
    await delay(10)
    ensureArrays()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'lead.view')
    requireLead(ctx, leadId)
    return (
      seedData.leadVerifications.find(
        (v) => v.leadId === leadId && v.tenantId === ctx.tenant.id,
      ) ?? null
    )
  },

  async listSignals(leadId: string): Promise<LeadVerificationSignal[]> {
    await delay(10)
    ensureArrays()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'lead.view')
    requireLead(ctx, leadId)
    const record = seedData.leadVerifications.find(
      (v) => v.leadId === leadId && v.tenantId === ctx.tenant.id,
    )
    if (!record) return []
    return seedData.leadVerificationSignals.filter((s) => s.verificationId === record.id)
  },

  async listEvidence(leadId: string): Promise<LeadVerificationEvidence[]> {
    await delay(10)
    ensureArrays()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'lead.view')
    requireLead(ctx, leadId)
    return seedData.leadVerificationEvidence.filter(
      (e) => e.leadId === leadId && e.tenantId === ctx.tenant.id,
    )
  },

  async listHistory(leadId: string): Promise<LeadVerificationHistory[]> {
    await delay(10)
    ensureArrays()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'lead.view')
    requireLead(ctx, leadId)
    return seedData.leadVerificationHistory
      .filter((h) => h.leadId === leadId && h.tenantId === ctx.tenant.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  },

  async getFreshness(leadId: string): Promise<LeadDataFreshness | null> {
    await delay(10)
    ensureArrays()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'lead.view')
    requireLead(ctx, leadId)
    return seedData.leadDataFreshness.find((f) => f.leadId === leadId) ?? null
  },

  async listQueue(filters?: {
    status?: string | null
    businessId?: string | null
    campaignId?: string | null
    minTrust?: number | null
    maxTrust?: number | null
  }): Promise<Lead[]> {
    await delay(15)
    ensureArrays()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'lead.view')
    await this.expireStaleVerifications(ctx.tenant.id)
    let rows = seedData.leads.filter((l) => l.tenantId === ctx.tenant.id)
    if (filters?.businessId) rows = rows.filter((l) => l.businessId === filters.businessId)
    if (filters?.campaignId) rows = rows.filter((l) => l.campaignId === filters.campaignId)
    if (filters?.status) {
      const s = filters.status
      rows = rows.filter((l) => {
        if (s === 'unverifiable') {
          return l.verificationStatus === 'unverifiable' || l.verificationStatus === 'unavailable'
        }
        return l.verificationStatus === s
      })
    }
    if (filters?.minTrust != null) {
      rows = rows.filter((l) => (l.trustScore ?? -1) >= filters.minTrust!)
    }
    if (filters?.maxTrust != null) {
      rows = rows.filter((l) => (l.trustScore ?? 101) <= filters.maxTrust!)
    }
    return rows.sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''))
  },

  // Named verify helpers for Prompt 11 API surface
  async verifyWebsite(leadId: string) {
    const { checkWebsite } = await import('./checks')
    const lead = seedData.leads.find((l) => l.id === leadId)
    if (!lead) throw new AppError('Lead not found', { code: 'not_found', status: 404 })
    return checkWebsite(lead)
  },
  async verifyEmail(leadId: string) {
    const { checkEmail } = await import('./checks')
    const lead = seedData.leads.find((l) => l.id === leadId)
    if (!lead) throw new AppError('Lead not found', { code: 'not_found', status: 404 })
    return checkEmail(lead)
  },
  async verifyPhone(leadId: string) {
    const { checkPhone } = await import('./checks')
    const lead = seedData.leads.find((l) => l.id === leadId)
    if (!lead) throw new AppError('Lead not found', { code: 'not_found', status: 404 })
    return checkPhone(lead)
  },
  async verifyAddress(leadId: string) {
    ensureArrays()
    const lead = seedData.leads.find((l) => l.id === leadId)
    if (!lead) throw new AppError('Lead not found', { code: 'not_found', status: 404 })
    const signals = outcomesToSignals({
      verificationId: 'ad_hoc',
      outcomes: [],
      lead,
      expiresAt: null,
    })
    return signals.find((s) => s.signalType === 'ADDRESS')
  },
  async verifyLocation(leadId: string) {
    const { checkLocation } = await import('./checks')
    const lead = seedData.leads.find((l) => l.id === leadId)
    if (!lead) throw new AppError('Lead not found', { code: 'not_found', status: 404 })
    const campaign = seedData.campaigns.find((c) => c.id === lead.campaignId)
    if (!campaign) throw new AppError('Campaign not found', { code: 'not_found', status: 404 })
    return checkLocation(lead, campaign.targeting)
  },
  async verifyBusinessCategory(leadId: string) {
    const { checkIndustry } = await import('./checks')
    const lead = seedData.leads.find((l) => l.id === leadId)
    if (!lead) throw new AppError('Lead not found', { code: 'not_found', status: 404 })
    const campaign = seedData.campaigns.find((c) => c.id === lead.campaignId)
    if (!campaign) throw new AppError('Campaign not found', { code: 'not_found', status: 404 })
    return checkIndustry(lead, campaign.targeting)
  },
  async calculateTrustScore(leadId: string) {
    const result = await this.getResult(leadId)
    return {
      trustScore: result?.trustScore ?? null,
      breakdown: result?.trustBreakdown ?? null,
      qualityScore: seedData.leads.find((l) => l.id === leadId)?.qualityScore ?? null,
    }
  },
  async completeVerification(jobId: string) {
    return this.processJob(jobId)
  },
}

/** Alias for Prompt 05 / 11 naming */
export const leadVerificationService = verificationQueueService
