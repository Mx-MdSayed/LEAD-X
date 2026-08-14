import type {
  Lead,
  LeadQualificationHistory,
  LeadQualificationResult,
  LeadReview,
  QualificationStatus,
  ReviewDecision,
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
} from '@/services/session/context'
import { env } from '@/config/env'
import { qualificationAdminConfig } from '@/config/qualification'
import { leadScoringService } from '@/services/scoring/leadScoringService'
import {
  MockAIQualificationProvider,
  OpenAIQualificationProvider,
  validateQualificationRaw,
  type QualificationAIProvider,
} from './qualificationProvider'
import { qualificationCreditService } from './qualificationCreditService'

function ensureArrays() {
  if (!seedData.leadQualificationResults) seedData.leadQualificationResults = []
  if (!seedData.leadQualificationHistory) seedData.leadQualificationHistory = []
  if (!seedData.leadReviews) seedData.leadReviews = []
}

function createProvider(): QualificationAIProvider {
  return env.aiProvider === 'openai'
    ? new OpenAIQualificationProvider()
    : new MockAIQualificationProvider()
}

const inFlight = new Set<string>()

function requireLead(ctx: { tenant: { id: string } }, leadId: string): Lead {
  const lead = seedData.leads.find((l) => l.id === leadId)
  if (!lead || lead.tenantId !== ctx.tenant.id) {
    throw new AppError('Lead not found', { code: 'not_found', status: 404 })
  }
  return lead
}

async function runQualification(leadId: string): Promise<LeadQualificationResult> {
  ensureArrays()
  const ctx = requireAuthContext()
  requirePermission(ctx, 'lead.qualify')
  const lead = requireLead(ctx, leadId)
  requireTenantBusiness(ctx, lead.businessId, { allowArchived: true })

  const campaign = seedData.campaigns.find((c) => c.id === lead.campaignId)
  if (!campaign || campaign.tenantId !== ctx.tenant.id) {
    throw new AppError('Campaign not found', { code: 'not_found', status: 404 })
  }
  if (!campaign.currentTargetingVersionId && !campaign.targeting) {
    throw new AppError('Campaign targeting version missing', {
      code: 'validation_failed',
      status: 400,
    })
  }

  if (inFlight.has(leadId)) {
    throw new AppError('Qualification already in progress for this lead.', {
      code: 'rate_limited',
      status: 429,
    })
  }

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
  })
  inFlight.add(leadId)

  try {
    const verification =
      seedData.leadVerificationResults.find((r) => r.leadId === lead.id) ?? null

    const provider = createProvider()
    let raw
    try {
      raw = validateQualificationRaw(
        await provider.qualifyLead({
          lead,
          campaign,
          verification,
        }),
      )
    } catch (error) {
      if (error instanceof AppError && error.code === 'ai_invalid_response') {
        // Do not invent a fallback score
        raw = {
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
        }
      } else if (error instanceof AppError && error.code === 'ai_unavailable') {
        throw error
      } else {
        throw new AppError('AI qualification failed.', {
          code: 'ai_unavailable',
          status: 503,
        })
      }
    }

    const verificationComponent =
      leadScoringService.calculateVerificationComponent(verification)
    const dataCompleteness = leadScoringService.calculateDataCompletenessScore(lead)
    const sourceScore = leadScoringService.calculateSourceScore(lead)
    const { qualityScore, breakdown } = leadScoringService.calculateQualityScore({
      verificationComponent,
      relevanceScore: raw.relevanceScore,
      intentScore: raw.intentScore,
      dataCompletenessScore: dataCompleteness,
      sourceScore,
    })

    const classification = leadScoringService.classify(qualityScore)
    const now = new Date().toISOString()
    const providerName = env.aiProvider === 'openai' ? 'openai' : 'mock'

    const result: LeadQualificationResult = {
      leadId: lead.id,
      campaignId: campaign.id,
      targetingVersionId: campaign.currentTargetingVersionId,
      qualificationStatus: raw.qualificationStatus as QualificationStatus,
      relevanceScore: raw.relevanceScore,
      intentScore: raw.intentScore,
      qualityScore,
      qualityClassification: classification,
      matchedCriteria: raw.matchedCriteria,
      unmatchedCriteria: raw.unmatchedCriteria,
      positiveSignals: raw.positiveSignals,
      negativeSignals: raw.negativeSignals,
      unknownSignals: raw.unknownSignals,
      reasoningSummary: raw.reasoningSummary,
      recommendation: raw.recommendation,
      confidence: raw.confidence,
      scoreBreakdown: breakdown,
      provider: providerName,
      model: qualificationAdminConfig.defaultModelLabel,
      promptVersion: QUALIFICATION_PROMPT_VERSION,
      createdAt: now,
    }

    // Persist on lead
    lead.qualityScore = qualityScore
    lead.relevanceScore = raw.relevanceScore
    lead.intentScore = raw.intentScore
    lead.qualificationStatus = result.qualificationStatus
    lead.qualityClassification = classification
    lead.updatedAt = now

    seedData.leadQualificationResults = seedData.leadQualificationResults.filter(
      (r) => r.leadId !== lead.id,
    )
    seedData.leadQualificationResults.unshift(result)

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

    // Update leadScores table-style seed
    const existingScore = seedData.leadScores.find((s) => s.leadId === lead.id)
    if (existingScore) {
      existingScore.verificationScore = verificationComponent
      existingScore.relevanceScore = raw.relevanceScore
      existingScore.intentScore = raw.intentScore
      existingScore.overallQualityScore = qualityScore
      existingScore.scoredAt = now
      existingScore.modelVersion = result.model
      existingScore.updatedAt = now
      existingScore.reasons = [
        ...result.positiveSignals.map((s) => ({
          signal: s,
          impact: 5,
          polarity: 'positive' as const,
          explanation: s,
        })),
        ...result.negativeSignals.map((s) => ({
          signal: s,
          impact: -5,
          polarity: 'negative' as const,
          explanation: s,
        })),
      ]
    } else {
      seedData.leadScores.unshift({
        id: `score_${crypto.randomUUID()}`,
        leadId: lead.id,
        tenantId: lead.tenantId,
        verificationScore: verificationComponent,
        relevanceScore: raw.relevanceScore,
        intentScore: raw.intentScore,
        overallQualityScore: qualityScore,
        reasons: [],
        scoredAt: now,
        modelVersion: result.model,
        createdAt: now,
        updatedAt: now,
      })
    }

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
        targetingVersionId: result.targetingVersionId,
        provider: result.provider,
        promptVersion: result.promptVersion,
      },
      timestamp: now,
      ipAddress: null,
    })

    await qualificationCreditService.consumeCredits(reservationId)
    return result
  } catch (error) {
    await qualificationCreditService.releaseCredits(reservationId)
    throw error
  } finally {
    inFlight.delete(leadId)
  }
}

export const aiQualificationService = {
  async qualifyLead(leadId: string): Promise<LeadQualificationResult> {
    await delay(40)
    return runQualification(leadId)
  },

  async requalifyLead(leadId: string): Promise<LeadQualificationResult> {
    await delay(40)
    // Preserves history — runQualification always appends
    return runQualification(leadId)
  },

  async qualifyBatch(leadIds: string[]): Promise<{
    results: LeadQualificationResult[]
    failures: Array<{ leadId: string; message: string }>
  }> {
    await delay(40)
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

    const results: LeadQualificationResult[] = []
    const failures: Array<{ leadId: string; message: string }> = []
    // Controlled concurrency of 3
    const concurrency = 3
    for (let i = 0; i < unique.length; i += concurrency) {
      const batch = unique.slice(i, i + concurrency)
      const settled = await Promise.allSettled(batch.map((id) => runQualification(id)))
      settled.forEach((item, idx) => {
        const id = batch[idx]!
        if (item.status === 'fulfilled') results.push(item.value)
        else {
          failures.push({
            leadId: id,
            message: item.reason instanceof Error ? item.reason.message : 'Qualification failed',
          })
        }
      })
    }
    return { results, failures }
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
        'Lead Quality Score is an internal relevance and data-quality indicator. It does not guarantee customer interest, purchase intent or conversion.',
    }
  },

  async getResult(leadId: string): Promise<LeadQualificationResult | null> {
    await delay(10)
    ensureArrays()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'lead.view')
    requireLead(ctx, leadId)
    return seedData.leadQualificationResults.find((r) => r.leadId === leadId) ?? null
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
    // Do NOT overwrite AI qualification result — store separately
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
