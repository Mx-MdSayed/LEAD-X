import type {
  AiQualificationJob,
  Lead,
  LeadQualificationHistory,
  LeadQualificationRecord,
  LeadQualificationResult,
  LeadQualityHistoryEntry,
  LeadReview,
  QualificationStatus,
  ReviewDecision,
  StructuredQualificationOutput,
} from '@/types'
import { AUDIT_ACTIONS } from '@/types'
import { QUALIFICATION_PROMPT_VERSION } from '@/types/qualification'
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
  classifyAiScore,
  derivePriority,
  deriveSegment,
  qualificationAdminConfig,
} from '@/config/qualification'
import { leadScoringService } from '@/services/scoring/leadScoringService'
import { validateQualificationRaw } from './qualificationProvider'
import { qualificationCreditService } from './qualificationCreditService'
import {
  aiProviderRegistry,
  validateStructuredQualificationOutput,
} from './aiProviderRegistry'
import { qualificationRuleEngine } from './qualificationRuleEngine'
import { qualificationPolicyService } from './qualificationPolicyService'
import { aiUsageService } from './aiUsageService'
import { leadCampaignService } from '@/services/leads/leadCampaignService'

function ensureArrays() {
  if (!seedData.leadQualificationResults) seedData.leadQualificationResults = []
  if (!seedData.leadQualificationHistory) seedData.leadQualificationHistory = []
  if (!seedData.leadReviews) seedData.leadReviews = []
  if (!seedData.leadQualifications) seedData.leadQualifications = []
  if (!seedData.aiQualificationJobs) seedData.aiQualificationJobs = []
  if (!seedData.leadQualityHistory) seedData.leadQualityHistory = []
}

const inFlight = new Set<string>()
const rateBuckets = new Map<string, number[]>()

function requireLead(ctx: { tenant: { id: string } }, leadId: string): Lead {
  const lead = seedData.leads.find((l) => l.id === leadId)
  if (!lead || lead.tenantId !== ctx.tenant.id) {
    throw new AppError('Lead not found', { code: 'not_found', status: 404 })
  }
  return lead
}

function collectMissing(lead: Lead): string[] {
  const missing: string[] = []
  if (!lead.email) missing.push('email')
  if (!lead.phone) missing.push('phone')
  if (!lead.website) missing.push('website')
  if (!lead.industry && !lead.businessType) missing.push('business_category')
  if (!lead.city && !lead.state) missing.push('location')
  return missing
}

function tryRateLimit(tenantId: string): void {
  const now = Date.now()
  const windowMs = 60_000
  const key = tenantId
  const arr = (rateBuckets.get(key) ?? []).filter((t) => now - t < windowMs)
  if (arr.length >= qualificationAdminConfig.tenantRateLimitPerMinute) {
    throw new AppError('AI qualification rate limit exceeded. Queued for later.', {
      code: 'rate_limited',
      status: 429,
    })
  }
  arr.push(now)
  rateBuckets.set(key, arr)
}

function isRetryableError(error: unknown): boolean {
  if (!(error instanceof AppError)) return false
  return (
    error.code === 'rate_limited' ||
    error.message.toLowerCase().includes('timeout') ||
    error.message.toLowerCase().includes('temporarily')
  )
}

async function callProviderWithFallback(input: {
  lead: Lead
  campaign: (typeof seedData.campaigns)[0]
  verification: (typeof seedData.leadVerificationResults)[0] | null
}): Promise<{ raw: ReturnType<typeof validateQualificationRaw>; providerId: string; structured: StructuredQualificationOutput | null }> {
  const primary = aiProviderRegistry.getPrimary()
  const started = Date.now()
  try {
    const rawUnchecked = await primary.qualify(input)
    const raw = validateQualificationRaw(rawUnchecked)
    // Build structured view from raw for Prompt 12 schema
    const structuredCandidate = {
      qualificationScore: raw.relevanceScore ?? 50,
      relevanceScore: raw.relevanceScore ?? 0,
      fitScore: raw.relevanceScore ?? 0,
      intentScore: raw.intentScore ?? 0,
      riskScore: raw.qualificationStatus === 'unqualified' ? 70 : 30,
      confidenceScore: raw.confidence ?? 50,
      classification: classifyAiScore(raw.relevanceScore),
      reasons: [...raw.positiveSignals, ...raw.negativeSignals].slice(0, 12),
      evidence: raw.matchedCriteria.map((c) => `Matched: ${c}`),
      missingInformation: raw.unknownSignals
        .filter((s) => /email|phone|website|missing|insufficient/i.test(s))
        .map((s) => s.toLowerCase()),
    }
    let structured: StructuredQualificationOutput | null = null
    try {
      // Only validate when scores present; insufficient_data may have nulls
      if (raw.relevanceScore != null && raw.intentScore != null) {
        structured = validateStructuredQualificationOutput({
          ...structuredCandidate,
          intentScore: raw.intentScore,
          confidenceScore: raw.confidence ?? 55,
        })
      } else if (raw.relevanceScore != null) {
        structured = validateStructuredQualificationOutput({
          ...structuredCandidate,
          intentScore: Math.max(0, Math.min(100, Math.round((raw.relevanceScore ?? 0) * 0.5))),
          confidenceScore: raw.confidence ?? 45,
        })
      }
    } catch {
      structured = null
    }
    aiUsageService.trackProvider({
      provider: primary.id,
      ok: true,
      latencyMs: Date.now() - started,
    })
    return { raw, providerId: primary.id, structured }
  } catch (error) {
    aiUsageService.trackProvider({
      provider: primary.id,
      ok: false,
      latencyMs: Date.now() - started,
      rateLimited: error instanceof AppError && error.code === 'rate_limited',
      error: error instanceof Error ? error.message : 'failed',
    })
    if (error instanceof AppError && error.code === 'ai_invalid_response') {
      throw error
    }
    if (!isRetryableError(error) && !(error instanceof AppError && error.code === 'ai_unavailable')) {
      // try fallback once for unavailable
    }
    const fallback = aiProviderRegistry.getFallback(primary.id)
    if (!fallback) {
      throw new AppError('AI_UNAVAILABLE — no fallback provider configured.', {
        code: 'ai_unavailable',
        status: 503,
      })
    }
    const raw = validateQualificationRaw(await fallback.qualify(input))
    aiUsageService.trackProvider({
      provider: fallback.id,
      ok: true,
      latencyMs: Date.now() - started,
    })
    return { raw, providerId: fallback.id, structured: null }
  }
}

async function runQualification(
  leadId: string,
  options?: { campaignId?: string; reason?: string },
): Promise<LeadQualificationResult> {
  ensureArrays()
  aiUsageService.ensureDefaultModels()
  const ctx = requireAuthContext()
  requirePermission(ctx, 'lead.qualify')
  requireActiveTenantOperational(ctx)
  const lead = requireLead(ctx, leadId)
  requireTenantBusiness(ctx, lead.businessId, { allowArchived: true })

  const campaignId = options?.campaignId ?? lead.campaignId
  const campaign = seedData.campaigns.find((c) => c.id === campaignId)
  if (!campaign || campaign.tenantId !== ctx.tenant.id) {
    throw new AppError('Campaign not found', { code: 'not_found', status: 404 })
  }
  if (!campaign.currentTargetingVersionId && !campaign.targeting) {
    throw new AppError('Campaign targeting version missing', {
      code: 'validation_failed',
      status: 400,
    })
  }

  if (inFlight.has(`${leadId}:${campaignId}`)) {
    throw new AppError('Qualification already in progress for this lead.', {
      code: 'rate_limited',
      status: 429,
    })
  }

  tryRateLimit(ctx.tenant.id)

  const credit = await qualificationCreditService.canQualify(ctx.tenant.id, 1)
  if (!credit.allowed) {
    throw new AppError(credit.reason ?? 'Insufficient lead credits.', {
      code: 'insufficient_credits',
      status: 402,
    })
  }

  const reservationId = `qres_${crypto.randomUUID()}`
  await qualificationCreditService.reserveCredits({
    tenantId: ctx.tenant.id,
    reservationId,
    leadCount: 1,
    referenceId: lead.id,
  })
  inFlight.add(`${leadId}:${campaignId}`)

  const nowStart = new Date().toISOString()
  seedData.auditLogs.unshift({
    id: `audit_${crypto.randomUUID()}`,
    userId: ctx.user.id,
    tenantId: ctx.tenant.id,
    businessId: lead.businessId,
    action: AUDIT_ACTIONS.LEAD_QUALIFICATION_STARTED,
    entityType: 'lead',
    entityId: lead.id,
    metadata: { campaignId, reason: options?.reason ?? null },
    timestamp: nowStart,
    ipAddress: null,
  })

  lead.qualificationLifecycle = 'PROCESSING'

  try {
    const verification =
      seedData.leadVerificationResults.find((r) => r.leadId === lead.id) ?? null
    const missingInformation = collectMissing(lead)
    const policy = qualificationPolicyService.resolve({
      tenantId: lead.tenantId,
      businessId: lead.businessId,
      campaignId: campaign.id,
    })

    let providerResult
    try {
      providerResult = await callProviderWithFallback({ lead, campaign, verification })
    } catch (error) {
      if (error instanceof AppError && error.code === 'ai_invalid_response') {
        providerResult = {
          raw: {
            qualificationStatus: 'insufficient_data' as const,
            relevanceScore: null,
            intentScore: null,
            matchedCriteria: [],
            unmatchedCriteria: [],
            positiveSignals: [],
            negativeSignals: [],
            unknownSignals: ['AI output could not be validated'],
            reasoningSummary:
              'AI qualification response was invalid or incomplete. No quality score was invented.',
            recommendation: 'Retry qualification later.',
            confidence: null,
          },
          providerId: 'none',
          structured: null,
        }
      } else if (error instanceof AppError && error.code === 'ai_unavailable') {
        lead.qualificationLifecycle = 'FAILED'
        throw error
      } else {
        throw new AppError('AI qualification failed.', {
          code: 'ai_unavailable',
          status: 503,
        })
      }
    }

    const raw = providerResult.raw
    const verificationComponent =
      leadScoringService.calculateVerificationComponent(verification)
    const dataCompleteness = leadScoringService.calculateDataCompletenessScore(lead)
    const sourceScore = leadScoringService.calculateSourceScore(lead)

    // Prefer deterministic relevance when available
    const relevanceCalc = leadScoringService.calculateRelevanceScore({ lead, campaign })
    const relevanceScore = raw.relevanceScore ?? relevanceCalc.score
    const intentScore =
      raw.intentScore ??
      leadScoringService.calculateIntentComponent({ lead, relevanceScore })

    const { qualityScore: baseQuality, breakdown } = leadScoringService.calculateQualityScore({
      verificationComponent,
      relevanceScore,
      intentScore,
      dataCompletenessScore: dataCompleteness,
      sourceScore,
    })

    let aiClassification =
      providerResult.structured?.classification ?? classifyAiScore(baseQuality)
    let qualificationStatus = raw.qualificationStatus as QualificationStatus

    const ruled = qualificationRuleEngine.apply({
      lead,
      campaign,
      verification,
      qualityScore: baseQuality,
      relevanceScore,
      intentScore,
      classification: aiClassification,
      qualificationStatus,
      policy: policy.id === 'qpol_default' ? null : policy,
      missingInformation,
    })

    if (ruled.rejected) {
      throw new AppError(ruled.reasons.join(' ') || 'Qualification rejected by policy.', {
        code: 'validation_failed',
        status: 400,
      })
    }

    const qualityScore = ruled.qualityScore
    aiClassification = ruled.classification ?? 'REVIEW'
    qualificationStatus = ruled.qualificationStatus
    const classification = leadScoringService.classify(qualityScore)

    const riskScore =
      providerResult.structured?.riskScore ??
      (verification?.status === 'failed'
        ? 75
        : lead.duplicateRisk === 'HIGH'
          ? 70
          : lead.duplicateRisk === 'MEDIUM'
            ? 45
            : 25)

    const fitScore = providerResult.structured?.fitScore ?? relevanceScore
    const confidence =
      providerResult.structured?.confidenceScore ?? raw.confidence ?? null

    const priority = derivePriority({
      qualityScore,
      classification: aiClassification,
      verificationStatus: lead.verificationStatus,
      riskScore,
    })
    const segment = deriveSegment({
      qualityScore,
      qualificationStatus,
      classification: aiClassification,
    })

    const now = new Date().toISOString()
    const previousScore = lead.qualityScore

    const componentBreakdown = {
      relevance: relevanceScore,
      businessFit: relevanceCalc.matched.includes('Business Type') ? relevanceScore : null,
      locationFit: relevanceCalc.matched.includes('Location') ? 100 : relevanceCalc.unmatched.includes('Location') ? 20 : null,
      offeringFit: relevanceScore,
      verification: verificationComponent,
      dataCompleteness,
      intentSignals: intentScore,
      freshness: lead.freshnessStatus === 'FRESH' ? 90 : lead.freshnessStatus === 'RECENT' ? 70 : 40,
      risk: riskScore,
      campaignMatch: relevanceScore,
      total: qualityScore,
    }

    const evidence = [
      ...(providerResult.structured?.evidence ?? []),
      ...relevanceCalc.positive.map((p) => p),
      ...(ruled.reasons.length ? ruled.reasons.map((r) => `Rule: ${r}`) : []),
    ]

    const result: LeadQualificationResult = {
      leadId: lead.id,
      campaignId: campaign.id,
      targetingVersionId: campaign.currentTargetingVersionId,
      qualificationStatus,
      relevanceScore,
      intentScore,
      qualityScore,
      fitScore,
      riskScore,
      dataCompletenessScore: dataCompleteness,
      qualityClassification: classification,
      aiClassification,
      lifecycleStatus: qualificationStatus === 'requires_review' ? 'REQUIRES_REVIEW' : 'COMPLETED',
      matchedCriteria: raw.matchedCriteria.length ? raw.matchedCriteria : relevanceCalc.matched,
      unmatchedCriteria: raw.unmatchedCriteria.length
        ? raw.unmatchedCriteria
        : relevanceCalc.unmatched,
      positiveSignals: raw.positiveSignals.length ? raw.positiveSignals : relevanceCalc.positive,
      negativeSignals: raw.negativeSignals.length ? raw.negativeSignals : relevanceCalc.negative,
      unknownSignals: [
        ...raw.unknownSignals,
        ...missingInformation.map((m) => `Missing: ${m}`),
      ],
      reasoningSummary: [
        raw.reasoningSummary,
        'Evidence vs inference: matched criteria are evidence; intent remains conservative when signals are thin.',
        'Trust Score (data reliability) is separate from Lead Quality Score (campaign fit).',
      ].join('\n'),
      recommendation: raw.recommendation,
      confidence,
      scoreBreakdown: breakdown,
      componentBreakdown,
      missingInformation,
      evidence,
      priority,
      segment,
      trustScoreSnapshot: lead.trustScore ?? null,
      provider: providerResult.providerId === 'mock_llm' ? 'mock' : providerResult.providerId === 'openai_llm' ? 'openai' : providerResult.providerId,
      model: qualificationAdminConfig.defaultModelLabel,
      promptVersion: QUALIFICATION_PROMPT_VERSION,
      policyVersion: qualificationAdminConfig.policyVersion,
      createdAt: now,
    }

    // Persist on lead (primary campaign) when qualifying primary campaign
    if (campaign.id === lead.campaignId) {
      lead.qualityScore = qualityScore
      lead.relevanceScore = relevanceScore
      lead.intentScore = intentScore
      lead.qualificationStatus = qualificationStatus
      lead.qualityClassification = classification
      lead.priority = priority
      lead.leadSegment = segment
      lead.qualificationLifecycle = result.lifecycleStatus ?? 'COMPLETED'
      lead.updatedAt = now
    }

    // Campaign-specific: keep per-campaign results (do not only key by leadId)
    seedData.leadQualificationResults = seedData.leadQualificationResults.filter(
      (r) => !(r.leadId === lead.id && r.campaignId === campaign.id),
    )
    seedData.leadQualificationResults.unshift(result)

    const record: LeadQualificationRecord = {
      id: `lqrec_${crypto.randomUUID()}`,
      tenantId: lead.tenantId,
      businessId: lead.businessId,
      campaignId: campaign.id,
      leadId: lead.id,
      modelProvider: providerResult.providerId,
      modelName: result.model ?? 'unknown',
      qualificationScore: qualityScore,
      intentScore,
      relevanceScore,
      fitScore: fitScore ?? null,
      dataCompletenessScore: dataCompleteness,
      riskScore,
      confidenceScore: confidence,
      classification: aiClassification,
      qualityClassification: classification,
      qualificationStatus,
      lifecycleStatus: result.lifecycleStatus ?? 'COMPLETED',
      reasoning: result.reasoningSummary,
      evidence,
      missingInformation,
      targetingVersionId: campaign.currentTargetingVersionId,
      promptVersion: result.promptVersion,
      policyVersion: result.policyVersion ?? qualificationAdminConfig.policyVersion,
      priority,
      segment,
      trustScoreSnapshot: lead.trustScore ?? null,
      createdAt: now,
      updatedAt: now,
    }
    seedData.leadQualifications.unshift(record)

    const history: LeadQualificationHistory = {
      id: `lqh_${crypto.randomUUID()}`,
      leadId: lead.id,
      campaignId: campaign.id,
      tenantId: lead.tenantId,
      targetingVersionId: campaign.currentTargetingVersionId,
      provider: result.provider,
      model: result.model,
      promptVersion: result.promptVersion,
      qualificationStatus: result.qualificationStatus,
      relevanceScore: result.relevanceScore,
      intentScore: result.intentScore,
      qualityScore: result.qualityScore,
      qualityClassification: result.qualityClassification,
      matchedCriteria: result.matchedCriteria,
      unmatchedCriteria: result.unmatchedCriteria,
      positiveSignals: result.positiveSignals,
      negativeSignals: result.negativeSignals,
      unknownSignals: result.unknownSignals,
      reasoningSummary: result.reasoningSummary,
      recommendation: result.recommendation,
      confidence: result.confidence,
      scoreBreakdown: result.scoreBreakdown,
      createdAt: now,
    }
    seedData.leadQualificationHistory.unshift(history)

    const qh: LeadQualityHistoryEntry = {
      id: `lqhist_${crypto.randomUUID()}`,
      tenantId: lead.tenantId,
      leadId: lead.id,
      campaignId: campaign.id,
      oldScore: previousScore,
      newScore: qualityScore,
      reason: options?.reason ?? 'AI qualification completed',
      model: result.model,
      policyVersion: result.policyVersion ?? null,
      createdAt: now,
    }
    seedData.leadQualityHistory.unshift(qh)

    // leadScores snapshot
    const existingScore = seedData.leadScores.find((s) => s.leadId === lead.id)
    if (existingScore) {
      existingScore.verificationScore = verificationComponent
      existingScore.relevanceScore = relevanceScore
      existingScore.intentScore = intentScore
      existingScore.overallQualityScore = qualityScore
      existingScore.scoredAt = now
      existingScore.modelVersion = result.model
      existingScore.updatedAt = now
    } else {
      seedData.leadScores.unshift({
        id: `score_${crypto.randomUUID()}`,
        leadId: lead.id,
        tenantId: lead.tenantId,
        verificationScore: verificationComponent,
        relevanceScore,
        intentScore,
        overallQualityScore: qualityScore,
        reasons: [],
        scoredAt: now,
        modelVersion: result.model,
        createdAt: now,
        updatedAt: now,
      })
    }

    // Sync lead_campaigns link when present
    try {
      await leadCampaignService.linkLeadToCampaign({
        leadId: lead.id,
        campaignId: campaign.id,
        qualityScore,
        qualificationStatus,
        verificationStatus: lead.verificationStatus,
      })
    } catch {
      /* optional */
    }

    aiUsageService.record({
      tenantId: ctx.tenant.id,
      businessId: lead.businessId,
      campaignId: campaign.id,
      leadId: lead.id,
      provider: providerResult.providerId,
      model: result.model ?? 'unknown',
      task: 'LEAD_QUALIFICATION',
      inputUnits: 1,
      outputUnits: 1,
      creditsUsed: qualificationAdminConfig.estimatedCreditsPerLead,
      estimatedCost: 0,
    })

    seedData.auditLogs.unshift({
      id: `audit_${crypto.randomUUID()}`,
      userId: ctx.user.id,
      tenantId: ctx.tenant.id,
      businessId: lead.businessId,
      action: AUDIT_ACTIONS.LEAD_QUALIFICATION_COMPLETED,
      entityType: 'lead',
      entityId: lead.id,
      metadata: {
        qualificationStatus: result.qualificationStatus,
        qualityScore: result.qualityScore,
        trustScore: lead.trustScore ?? null,
        targetingVersionId: result.targetingVersionId,
        provider: result.provider,
        promptVersion: result.promptVersion,
        policyVersion: result.policyVersion,
        campaignId: campaign.id,
      },
      timestamp: now,
      ipAddress: null,
    })

    await qualificationCreditService.consumeCredits(reservationId)
    return result
  } catch (error) {
    await qualificationCreditService.releaseCredits(reservationId)
    seedData.auditLogs.unshift({
      id: `audit_${crypto.randomUUID()}`,
      userId: ctx.user.id,
      tenantId: ctx.tenant.id,
      businessId: lead.businessId,
      action: AUDIT_ACTIONS.LEAD_QUALIFICATION_FAILED,
      entityType: 'lead',
      entityId: lead.id,
      metadata: { error: error instanceof Error ? error.message : 'failed' },
      timestamp: new Date().toISOString(),
      ipAddress: null,
    })
    lead.qualificationLifecycle = 'FAILED'
    throw error
  } finally {
    inFlight.delete(`${leadId}:${campaignId}`)
  }
}

export const aiQualificationService = {
  async qualifyLead(leadId: string, campaignId?: string): Promise<LeadQualificationResult> {
    await delay(40)
    return runQualification(leadId, { campaignId })
  },

  async requalifyLead(leadId: string, reason?: string): Promise<LeadQualificationResult> {
    await delay(40)
    const ctx = requireAuthContext()
    const lead = requireLead(ctx, leadId)
    seedData.auditLogs.unshift({
      id: `audit_${crypto.randomUUID()}`,
      userId: ctx.user.id,
      tenantId: ctx.tenant.id,
      businessId: lead.businessId,
      action: AUDIT_ACTIONS.LEAD_REQUALIFICATION,
      entityType: 'lead',
      entityId: lead.id,
      metadata: { reason: reason ?? 'manual' },
      timestamp: new Date().toISOString(),
      ipAddress: null,
    })
    return runQualification(leadId, { reason: reason ?? 'Requalification' })
  },

  async qualifyBatch(leadIds: string[]): Promise<{
    results: LeadQualificationResult[]
    failures: Array<{ leadId: string; message: string }>
    job: AiQualificationJob
  }> {
    await delay(40)
    ensureArrays()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'lead.qualify')
    const unique = [...new Set(leadIds)].slice(0, qualificationAdminConfig.batchLimit)
    const credit = await qualificationCreditService.canQualify(ctx.tenant.id, unique.length || 1)
    if (!credit.allowed) {
      throw new AppError(credit.reason ?? 'Insufficient lead credits.', {
        code: 'insufficient_credits',
        status: 402,
      })
    }

    const now = new Date().toISOString()
    const job: AiQualificationJob = {
      id: `aqj_${crypto.randomUUID()}`,
      tenantId: ctx.tenant.id,
      businessId: null,
      campaignId: null,
      requestedCount: unique.length,
      processedCount: 0,
      qualifiedCount: 0,
      failedCount: 0,
      status: 'queued',
      startedAt: null,
      completedAt: null,
      createdAt: now,
      requestedBy: ctx.user.id,
      leadIds: unique,
      errorMessage: null,
    }
    seedData.aiQualificationJobs.unshift(job)
    job.status = 'running'
    job.startedAt = new Date().toISOString()

    const results: LeadQualificationResult[] = []
    const failures: Array<{ leadId: string; message: string }> = []
    const concurrency = qualificationAdminConfig.concurrency
    for (let i = 0; i < unique.length; i += concurrency) {
      const batch = unique.slice(i, i + concurrency)
      const settled = await Promise.allSettled(batch.map((id) => runQualification(id)))
      settled.forEach((item, idx) => {
        const id = batch[idx]!
        job.processedCount += 1
        if (item.status === 'fulfilled') {
          results.push(item.value)
          if (
            item.value.qualificationStatus === 'qualified' ||
            item.value.qualificationStatus === 'partially_qualified'
          ) {
            job.qualifiedCount += 1
          }
        } else {
          job.failedCount += 1
          failures.push({
            leadId: id,
            message: item.reason instanceof Error ? item.reason.message : 'Qualification failed',
          })
        }
      })
    }

    job.completedAt = new Date().toISOString()
    job.status =
      job.failedCount === 0 ? 'completed' : job.qualifiedCount > 0 ? 'partial' : 'failed'
    return { results, failures, job }
  },

  async qualifyCampaign(campaignId: string, limit = 50): Promise<AiQualificationJob> {
    await delay(30)
    const ctx = requireAuthContext()
    requirePermission(ctx, 'lead.qualify')
    const campaign = seedData.campaigns.find((c) => c.id === campaignId)
    if (!campaign || campaign.tenantId !== ctx.tenant.id) {
      throw new AppError('Campaign not found', { code: 'not_found', status: 404 })
    }
    const leads = seedData.leads
      .filter(
        (l) =>
          l.campaignId === campaignId &&
          l.tenantId === ctx.tenant.id &&
          (l.qualificationStatus == null ||
            l.qualificationLifecycle === 'STALE' ||
            l.qualificationLifecycle === 'REQUIRES_REQUALIFICATION' ||
            l.qualificationLifecycle === 'PENDING'),
      )
      .slice(0, limit)
    const { job } = await this.qualifyBatch(leads.map((l) => l.id))
    job.campaignId = campaignId
    job.businessId = campaign.businessId
    return job
  },

  async qualifyNewlyVerified(campaignId?: string): Promise<AiQualificationJob> {
    await delay(20)
    const ctx = requireAuthContext()
    requirePermission(ctx, 'lead.qualify')
    const leads = seedData.leads.filter(
      (l) =>
        l.tenantId === ctx.tenant.id &&
        (!campaignId || l.campaignId === campaignId) &&
        (l.verificationStatus === 'verified' ||
          l.verificationStatus === 'partially_verified') &&
        l.qualificationStatus == null,
    )
    const { job } = await this.qualifyBatch(leads.map((l) => l.id).slice(0, 50))
    job.campaignId = campaignId ?? null
    return job
  },

  async getJob(jobId: string): Promise<AiQualificationJob> {
    await delay(10)
    ensureArrays()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'lead.view')
    const job = seedData.aiQualificationJobs.find((j) => j.id === jobId)
    if (!job || job.tenantId !== ctx.tenant.id) {
      throw new AppError('AI job not found', { code: 'not_found', status: 404 })
    }
    return job
  },

  async listJobs(): Promise<AiQualificationJob[]> {
    await delay(10)
    ensureArrays()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'lead.view')
    return seedData.aiQualificationJobs.filter((j) => j.tenantId === ctx.tenant.id)
  },

  /** Mark qualifications stale when targeting changes */
  async markStaleForCampaign(campaignId: string): Promise<number> {
    ensureArrays()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'campaign.update')
    const campaign = seedData.campaigns.find((c) => c.id === campaignId)
    if (!campaign || campaign.tenantId !== ctx.tenant.id) {
      throw new AppError('Campaign not found', { code: 'not_found', status: 404 })
    }
    let count = 0
    const now = new Date().toISOString()
    for (const r of seedData.leadQualifications) {
      if (r.campaignId !== campaignId || r.tenantId !== ctx.tenant.id) continue
      if (
        r.lifecycleStatus === 'STALE' ||
        r.lifecycleStatus === 'REQUIRES_REQUALIFICATION'
      ) {
        continue
      }
      const versionMismatch =
        Boolean(r.targetingVersionId) &&
        Boolean(campaign.currentTargetingVersionId) &&
        r.targetingVersionId !== campaign.currentTargetingVersionId
      r.lifecycleStatus = versionMismatch ? 'REQUIRES_REQUALIFICATION' : 'STALE'
      r.updatedAt = now
      count += 1
    }
    for (const lead of seedData.leads) {
      if (lead.campaignId !== campaignId || lead.tenantId !== ctx.tenant.id) continue
      if (lead.qualificationStatus) {
        lead.qualificationLifecycle = 'REQUIRES_REQUALIFICATION'
      }
    }
    for (const r of seedData.leadQualificationResults) {
      if (r.campaignId !== campaignId) continue
      r.lifecycleStatus = 'STALE'
    }
    return count
  },

  async explainScore(leadId: string): Promise<{
    result: LeadQualificationResult | null
    disclaimer: string
  }> {
    await delay(10)
    ensureArrays()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'lead.view')
    requireLead(ctx, leadId)
    return {
      result: seedData.leadQualificationResults.find((r) => r.leadId === leadId) ?? null,
      disclaimer:
        'Lead Quality Score is an internal relevance and data-quality indicator. It does not guarantee customer interest, purchase intent or conversion. Trust Score remains separate.',
    }
  },

  async getResult(leadId: string, campaignId?: string): Promise<LeadQualificationResult | null> {
    await delay(10)
    ensureArrays()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'lead.view')
    const lead = requireLead(ctx, leadId)
    return (
      seedData.leadQualificationResults.find(
        (r) =>
          r.leadId === leadId &&
          (!campaignId || r.campaignId === campaignId) &&
          r.campaignId === (campaignId ?? lead.campaignId),
      ) ??
      seedData.leadQualificationResults.find((r) => r.leadId === leadId) ??
      null
    )
  },

  async listHistory(leadId: string): Promise<LeadQualificationHistory[]> {
    await delay(10)
    ensureArrays()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'lead.view')
    requireLead(ctx, leadId)
    return seedData.leadQualificationHistory
      .filter((h) => h.leadId === leadId && h.tenantId === ctx.tenant.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  },

  async listQualityHistory(leadId: string): Promise<LeadQualityHistoryEntry[]> {
    await delay(10)
    ensureArrays()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'lead.view')
    requireLead(ctx, leadId)
    return seedData.leadQualityHistory.filter(
      (h) => h.leadId === leadId && h.tenantId === ctx.tenant.id,
    )
  },

  async refineQualificationCriteria(campaignId: string): Promise<{ criteria: string[] }> {
    await delay(30)
    const ctx = requireAuthContext()
    requirePermission(ctx, 'campaign.update')
    const campaign = seedData.campaigns.find((c) => c.id === campaignId)
    if (!campaign || campaign.tenantId !== ctx.tenant.id) {
      throw new AppError('Campaign not found', { code: 'not_found', status: 404 })
    }
    return {
      criteria: [
        ...campaign.targeting.qualificationCriteria,
        'Active business presence in target geography',
        'Category alignment with campaign products/services',
      ].filter((v, i, arr) => arr.indexOf(v) === i),
    }
  },

  async submitReview(input: {
    leadId: string
    decision: ReviewDecision
    note?: string
  }): Promise<LeadReview> {
    await delay(20)
    ensureArrays()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'lead.update')
    const lead = requireLead(ctx, input.leadId)
    const now = new Date().toISOString()
    const review: LeadReview = {
      id: `lrev_${crypto.randomUUID()}`,
      tenantId: ctx.tenant.id,
      leadId: lead.id,
      reviewerId: ctx.user.id,
      decision: input.decision,
      note: input.note?.trim() ?? '',
      createdAt: now,
      updatedAt: now,
    }
    seedData.leadReviews.unshift(review)
    seedData.auditLogs.unshift({
      id: `audit_${crypto.randomUUID()}`,
      userId: ctx.user.id,
      tenantId: ctx.tenant.id,
      businessId: lead.businessId,
      action: AUDIT_ACTIONS.LEAD_REVIEW_SUBMITTED,
      entityType: 'lead_review',
      entityId: review.id,
      metadata: { leadId: lead.id, decision: review.decision },
      timestamp: now,
      ipAddress: null,
    })
    return review
  },

  async listReviews(leadId: string): Promise<LeadReview[]> {
    await delay(10)
    ensureArrays()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'lead.view')
    requireLead(ctx, leadId)
    return seedData.leadReviews.filter((r) => r.leadId === leadId && r.tenantId === ctx.tenant.id)
  },
}
