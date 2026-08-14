import type {
  Lead,
  LeadDataFreshness,
  LeadVerificationEvidence,
  LeadVerificationHistory,
  LeadVerificationJob,
  LeadVerificationResult,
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
} from '@/services/session/context'
import {
  allProfileChecks,
  getVerificationProfile,
  verificationAdminConfig,
} from '@/config/verification'
import { MockVerificationProvider, ProviderUnavailableError } from './mock'
import { verificationRuleEngine } from './verificationRuleEngine'
import { verificationRateLimiter } from './verificationRateLimiter'
import { verificationCreditService } from './verificationCreditService'
import { runAllChecks } from './checks'

function ensureArrays() {
  if (!seedData.leadVerificationJobs) seedData.leadVerificationJobs = []
  if (!seedData.leadVerificationEvidence) seedData.leadVerificationEvidence = []
  if (!seedData.leadVerificationHistory) seedData.leadVerificationHistory = []
  if (!seedData.leadDataFreshness) seedData.leadDataFreshness = []
  if (!seedData.leadVerificationResults) seedData.leadVerificationResults = []
  if (!seedData.verificationQueue) seedData.verificationQueue = []
  if (!seedData.leadDuplicates) seedData.leadDuplicates = []
  if (!seedData.leadSourceRecords) seedData.leadSourceRecords = []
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
  const existing = seedData.leadDataFreshness.find((f) => f.leadId === lead.id)
  const days = verificationAdminConfig.freshnessDays.business
  const next =
    verifiedAt != null
      ? new Date(new Date(verifiedAt).getTime() + days * 24 * 60 * 60 * 1000).toISOString()
      : null
  if (existing) {
    existing.lastDiscoveredAt = existing.lastDiscoveredAt ?? lead.createdAt
    existing.lastVerifiedAt = verifiedAt ?? existing.lastVerifiedAt
    existing.nextVerificationAt = next
    return existing
  }
  const row: LeadDataFreshness = {
    leadId: lead.id,
    tenantId: lead.tenantId,
    lastDiscoveredAt: lead.createdAt,
    lastVerifiedAt: verifiedAt,
    nextVerificationAt: next,
  }
  seedData.leadDataFreshness.unshift(row)
  return row
}

const provider = new MockVerificationProvider()

async function processJobInternal(job: LeadVerificationJob): Promise<LeadVerificationResult> {
  ensureArrays()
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
      lead.verificationStatus = 'unavailable'
      lead.updatedAt = job.completedAt
      throw error
    }
  }

  const evaluation = verificationRuleEngine.evaluateLead({
    leadId: lead.id,
    tenantId: lead.tenantId,
    jobId: job.id,
    outcomes,
    profileId: job.profileId,
    providerUnavailable,
  })

  // Replace prior evidence for this job
  seedData.leadVerificationEvidence = seedData.leadVerificationEvidence.filter(
    (e) => e.verificationJobId !== job.id,
  )
  seedData.leadVerificationEvidence.unshift(...evaluation.evidence)

  job.checksCompleted = outcomes.length
  job.checksPassed = evaluation.passedChecks.length
  job.checksFailed = evaluation.failedChecks.length
  job.checksUnknown = evaluation.unknownChecks.length
  job.status =
    evaluation.status === 'unavailable'
      ? 'partial'
      : evaluation.status === 'failed'
        ? 'completed'
        : 'completed'
  job.completedAt = new Date().toISOString()
  job.updatedAt = job.completedAt
  job.errorMessage = providerUnavailable
    ? 'Verification provider unavailable'
    : null

  lead.verificationStatus = evaluation.status
  // qualityScore remains for Prompt 06 overall scoring — store confidence separately via result
  lead.updatedAt = job.completedAt
  if (evaluation.status === 'verified') {
    lead.status = lead.status === 'discovered' || lead.status === 'new' ? 'in_review' : lead.status
  }

  const result: LeadVerificationResult = {
    leadId: lead.id,
    jobId: job.id,
    status: evaluation.status,
    verifiedAt:
      evaluation.status === 'verified' || evaluation.status === 'partially_verified'
        ? job.completedAt
        : null,
    passedChecks: evaluation.passedChecks,
    failedChecks: evaluation.failedChecks,
    unknownChecks: evaluation.unknownChecks,
    verificationProfile: job.profileId,
    explanation: evaluation.explanation,
    evidenceCount: evaluation.evidence.length,
    confidenceScore: evaluation.confidenceScore,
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
    score: evaluation.confidenceScore,
    profile: job.profileId,
    explanation: evaluation.explanation,
    createdAt: job.completedAt,
  }
  seedData.leadVerificationHistory.unshift(history)

  upsertFreshness(lead, result.verifiedAt)

  // Mark queue item processed
  const queueItem = seedData.verificationQueue.find(
    (q) => q.leadId === lead.id && q.status !== 'completed',
  )
  if (queueItem) {
    queueItem.status = 'completed'
  }

  return result
}

export const verificationQueueService = {
  async enqueueLead(
    leadId: string,
    options?: { profileId?: VerificationProfileId },
  ): Promise<LeadVerificationJob> {
    await delay(30)
    ensureArrays()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'lead.verify')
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
        metadata: { status: result.status, confidenceScore: result.confidenceScore },
        timestamp: new Date().toISOString(),
        ipAddress: null,
      })
      return job
    } catch (error) {
      await verificationCreditService.releaseCredits(reservationId)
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
          (l.verificationStatus === 'pending' || l.verificationStatus === 'unavailable'),
      )
      .slice(0, options?.limit ?? 50)

    const credit = await verificationCreditService.canVerify(ctx.tenant.id, pending.length || 1)
    if (!credit.allowed) {
      throw new AppError(credit.reason ?? 'Insufficient lead credits.', {
        code: 'insufficient_credits',
        status: 402,
      })
    }

    const jobs: LeadVerificationJob[] = []
    // Controlled concurrency
    const concurrency = verificationAdminConfig.concurrency
    for (let i = 0; i < pending.length; i += concurrency) {
      const batch = pending.slice(i, i + concurrency)
      const results = await Promise.all(
        batch.map((lead) =>
          this.enqueueLead(lead.id, { profileId: options?.profileId }).catch((error) => {
            if (error instanceof AppError) throw error
            return null
          }),
        ),
      )
      for (const job of results) {
        if (job) jobs.push(job)
      }
    }
    return jobs
  },

  async enqueueSelected(
    leadIds: string[],
    options?: { profileId?: VerificationProfileId },
  ): Promise<LeadVerificationJob[]> {
    await delay(40)
    const ctx = requireAuthContext()
    requirePermission(ctx, 'lead.verify')
    const unique = [...new Set(leadIds)].slice(0, 50)
    const credit = await verificationCreditService.canVerify(ctx.tenant.id, unique.length || 1)
    if (!credit.allowed) {
      throw new AppError(credit.reason ?? 'Insufficient lead credits.', {
        code: 'insufficient_credits',
        status: 402,
      })
    }

    const jobs: LeadVerificationJob[] = []
    const concurrency = verificationAdminConfig.concurrency
    for (let i = 0; i < unique.length; i += concurrency) {
      const batch = unique.slice(i, i + concurrency)
      const results = await Promise.all(batch.map((id) => this.enqueueLead(id, options)))
      jobs.push(...results)
    }
    return jobs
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
    if (previous.retryCount >= verificationAdminConfig.maxRetries) {
      const lead = requireLead(ctx, previous.leadId)
      lead.verificationStatus = 'unavailable'
      lead.updatedAt = new Date().toISOString()
      throw new AppError(
        'Maximum verification retries reached. Status set to Unable to Verify.',
        { code: 'max_retries', status: 400 },
      )
    }
    const job = await this.enqueueLead(previous.leadId, { profileId: previous.profileId })
    job.retryCount = previous.retryCount + 1
    return job
  },

  async reverifyLead(leadId: string): Promise<LeadVerificationJob> {
    // Preserve history — enqueue creates a new job + history row
    return this.enqueueLead(leadId)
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
}

/** Alias for Prompt 05 naming */
export const leadVerificationService = verificationQueueService
