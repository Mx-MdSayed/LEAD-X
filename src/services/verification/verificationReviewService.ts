import type {
  LeadVerificationOverride,
  LeadVerificationReview,
  VerificationReviewDecision,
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

function ensure() {
  if (!seedData.leadVerificationReviews) seedData.leadVerificationReviews = []
  if (!seedData.leadVerificationOverrides) seedData.leadVerificationOverrides = []
}

/**
 * Manual review / override for verification.
 * Reviews and overrides never mutate underlying verification signals.
 */
export const verificationReviewService = {
  async submitReview(input: {
    leadId: string
    decision: VerificationReviewDecision
    notes?: string
  }): Promise<LeadVerificationReview> {
    await delay(15)
    ensure()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'lead.update')
    const lead = seedData.leads.find((l) => l.id === input.leadId)
    if (!lead || lead.tenantId !== ctx.tenant.id) {
      throw new AppError('Lead not found', { code: 'not_found', status: 404 })
    }
    requireTenantBusiness(ctx, lead.businessId, { allowArchived: true })

    const review: LeadVerificationReview = {
      id: `lvr_${crypto.randomUUID()}`,
      tenantId: ctx.tenant.id,
      businessId: lead.businessId,
      campaignId: lead.campaignId,
      leadId: lead.id,
      userId: ctx.user.id,
      decision: input.decision,
      notes: input.notes ?? '',
      createdAt: new Date().toISOString(),
    }
    seedData.leadVerificationReviews.unshift(review)

    seedData.auditLogs.unshift({
      id: `audit_${crypto.randomUUID()}`,
      userId: ctx.user.id,
      tenantId: ctx.tenant.id,
      businessId: lead.businessId,
      action: AUDIT_ACTIONS.LEAD_VERIFICATION_REVIEWED,
      entityType: 'lead_verification_review',
      entityId: review.id,
      metadata: { leadId: lead.id, decision: review.decision },
      timestamp: review.createdAt,
      ipAddress: null,
    })

    return review
  },

  async listReviews(leadId: string): Promise<LeadVerificationReview[]> {
    await delay(10)
    ensure()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'lead.view')
    return seedData.leadVerificationReviews.filter(
      (r) => r.leadId === leadId && r.tenantId === ctx.tenant.id,
    )
  },

  /**
   * Manual override records a decision without changing signal evidence.
   */
  async recordOverride(input: {
    leadId: string
    overrideStatus: 'verified' | 'partially_verified' | 'failed' | 'unverifiable'
    reason: string
  }): Promise<LeadVerificationOverride> {
    await delay(15)
    ensure()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'lead.update')
    const lead = seedData.leads.find((l) => l.id === input.leadId)
    if (!lead || lead.tenantId !== ctx.tenant.id) {
      throw new AppError('Lead not found', { code: 'not_found', status: 404 })
    }
    requireTenantBusiness(ctx, lead.businessId, { allowArchived: true })
    if (!input.reason.trim()) {
      throw new AppError('Override reason is required', {
        code: 'validation_failed',
        status: 400,
      })
    }

    const previousStatus = lead.verificationStatus
    const verification = seedData.leadVerifications?.find((v) => v.leadId === lead.id) ?? null

    const override: LeadVerificationOverride = {
      id: `lvo_${crypto.randomUUID()}`,
      tenantId: ctx.tenant.id,
      leadId: lead.id,
      verificationId: verification?.id ?? null,
      userId: ctx.user.id,
      reason: input.reason.trim(),
      previousStatus,
      overrideStatus: input.overrideStatus,
      createdAt: new Date().toISOString(),
    }
    seedData.leadVerificationOverrides.unshift(override)

    // Apply display status only — signals/history remain intact
    lead.verificationStatus = input.overrideStatus
    lead.updatedAt = override.createdAt

    seedData.auditLogs.unshift({
      id: `audit_${crypto.randomUUID()}`,
      userId: ctx.user.id,
      tenantId: ctx.tenant.id,
      businessId: lead.businessId,
      action: AUDIT_ACTIONS.LEAD_VERIFICATION_OVERRIDE,
      entityType: 'lead_verification_override',
      entityId: override.id,
      metadata: {
        leadId: lead.id,
        previousStatus,
        overrideStatus: input.overrideStatus,
        reason: input.reason,
      },
      timestamp: override.createdAt,
      ipAddress: null,
    })

    return override
  },

  async listOverrides(leadId: string): Promise<LeadVerificationOverride[]> {
    await delay(10)
    ensure()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'lead.view')
    return seedData.leadVerificationOverrides.filter(
      (o) => o.leadId === leadId && o.tenantId === ctx.tenant.id,
    )
  },
}
