import type { DeliverBatchResult, Lead, LeadDeliveryRecord, LeadDeliveryStatus } from '@/types'
import { AUDIT_ACTIONS } from '@/types'
import { seedData } from '@/data/seed'
import { AppError } from '@/lib/errors'
import {
  delay,
  requireAuthContext,
  requirePermission,
  requireTenantBusiness,
} from '@/services/session/context'
import { deliveryPolicyService } from '@/services/verification/deliveryPolicyService'

function ensureArrays() {
  if (!seedData.leadDeliveries) seedData.leadDeliveries = []
}

function requireLead(ctx: { tenant: { id: string } }, leadId: string): Lead {
  const lead = seedData.leads.find((l) => l.id === leadId)
  if (!lead || lead.tenantId !== ctx.tenant.id) {
    throw new AppError('Lead not found', { code: 'not_found', status: 404 })
  }
  return lead
}

/**
 * Delivery = made available in LeadX inbox.
 * Separate from verified / qualified / converted.
 * Respects configurable deliveryPolicy (Prompt 11).
 */
export const leadDeliveryService = {
  async deliverLead(
    leadId: string,
    options?: {
      scheduleJobId?: string | null
      skipPolicyGate?: boolean
      automationRunId?: string | null
    },
  ): Promise<LeadDeliveryRecord> {
    await delay(10)
    ensureArrays()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'lead.update')
    const lead = requireLead(ctx, leadId)
    requireTenantBusiness(ctx, lead.businessId, { allowArchived: true })

    if (!options?.skipPolicyGate) {
      const gate = deliveryPolicyService.evaluate(lead)
      if (!gate.allowed) {
        throw new AppError(gate.reason, {
          code: 'delivery_policy_blocked',
          status: 422,
        })
      }
    }

    const existing = seedData.leadDeliveries.find((d) => d.leadId === lead.id)
    if (existing && existing.status !== 'pending' && existing.status !== 'review') {
      return existing
    }

    const now = new Date().toISOString()
    const record: LeadDeliveryRecord = existing ?? {
      id: `ldel_${crypto.randomUUID()}`,
      tenantId: lead.tenantId,
      businessId: lead.businessId,
      campaignId: lead.campaignId,
      leadId: lead.id,
      scheduleJobId: options?.scheduleJobId ?? null,
      automationRunId: options?.automationRunId ?? null,
      qualityScore: lead.qualityScore,
      trustScore: lead.trustScore ?? null,
      status: 'pending',
      deliveredAt: null,
      viewedAt: null,
      createdAt: now,
      updatedAt: now,
    }

    record.status = 'delivered'
    record.deliveredAt = now
    record.updatedAt = now
    record.qualityScore = lead.qualityScore
    record.trustScore = lead.trustScore ?? null
    if (options?.scheduleJobId) record.scheduleJobId = options.scheduleJobId
    if (options?.automationRunId) record.automationRunId = options.automationRunId

    lead.deliveryStatus = 'delivered'
    lead.deliveredAt = now
    lead.updatedAt = now

    if (!existing) seedData.leadDeliveries.unshift(record)

    seedData.auditLogs.unshift({
      id: `audit_${crypto.randomUUID()}`,
      userId: ctx.user.id,
      tenantId: ctx.tenant.id,
      businessId: lead.businessId,
      action: AUDIT_ACTIONS.LEAD_DELIVERED,
      entityType: 'lead',
      entityId: lead.id,
      metadata: {
        scheduleJobId: record.scheduleJobId,
        automationRunId: record.automationRunId,
      },
      timestamp: now,
      ipAddress: null,
    })

    return record
  },

  async queueForReview(
    leadId: string,
    options?: { scheduleJobId?: string | null; automationRunId?: string | null },
  ): Promise<LeadDeliveryRecord> {
    await delay(10)
    ensureArrays()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'lead.update')
    const lead = requireLead(ctx, leadId)
    requireTenantBusiness(ctx, lead.businessId, { allowArchived: true })

    const existing = seedData.leadDeliveries.find((d) => d.leadId === lead.id)
    if (existing && (existing.status === 'delivered' || existing.status === 'viewed')) {
      return existing
    }
    const now = new Date().toISOString()
    const record: LeadDeliveryRecord = existing ?? {
      id: `ldel_${crypto.randomUUID()}`,
      tenantId: lead.tenantId,
      businessId: lead.businessId,
      campaignId: lead.campaignId,
      leadId: lead.id,
      scheduleJobId: options?.scheduleJobId ?? null,
      automationRunId: options?.automationRunId ?? null,
      qualityScore: lead.qualityScore,
      trustScore: lead.trustScore ?? null,
      status: 'review',
      deliveredAt: null,
      viewedAt: null,
      createdAt: now,
      updatedAt: now,
    }
    record.status = 'review'
    record.updatedAt = now
    record.qualityScore = lead.qualityScore
    record.trustScore = lead.trustScore ?? null
    if (options?.scheduleJobId) record.scheduleJobId = options.scheduleJobId
    if (options?.automationRunId) record.automationRunId = options.automationRunId
    lead.deliveryStatus = 'pending'
    lead.updatedAt = now
    if (!existing) seedData.leadDeliveries.unshift(record)
    return record
  },

  async deliverBatch(
    leadIds: string[],
    options?: { scheduleJobId?: string | null; skipPolicyGate?: boolean },
  ): Promise<DeliverBatchResult> {
    await delay(20)
    const unique = [...new Set(leadIds)]
    let delivered = 0
    let skipped = 0
    const out: string[] = []
    for (const id of unique) {
      try {
        const lead = seedData.leads.find((l) => l.id === id)
        if (!lead || lead.deliveryStatus === 'delivered' || lead.deliveryStatus === 'viewed') {
          skipped += 1
          continue
        }
        await this.deliverLead(id, options)
        delivered += 1
        out.push(id)
      } catch {
        skipped += 1
      }
    }
    return { delivered, skipped, leadIds: out }
  },

  async getUndeliveredLeads(campaignId?: string): Promise<Lead[]> {
    await delay(10)
    const ctx = requireAuthContext()
    requirePermission(ctx, 'lead.view')
    return seedData.leads.filter(
      (l) =>
        l.tenantId === ctx.tenant.id &&
        (!campaignId || l.campaignId === campaignId) &&
        (l.deliveryStatus === 'pending' || !l.deliveryStatus),
    )
  },

  async markDelivered(leadId: string): Promise<LeadDeliveryRecord> {
    return this.deliverLead(leadId)
  },

  async markViewed(leadId: string): Promise<Lead> {
    await delay(10)
    const ctx = requireAuthContext()
    requirePermission(ctx, 'lead.view')
    const lead = requireLead(ctx, leadId)
    const now = new Date().toISOString()
    if (lead.deliveryStatus === 'pending') {
      lead.deliveryStatus = 'viewed'
      lead.deliveredAt = lead.deliveredAt ?? now
    } else if (lead.deliveryStatus === 'delivered') {
      lead.deliveryStatus = 'viewed'
    }
    lead.updatedAt = now
    ensureArrays()
    const rec = seedData.leadDeliveries.find((d) => d.leadId === leadId)
    if (rec) {
      rec.status = 'viewed'
      rec.viewedAt = now
      rec.updatedAt = now
    }
    return lead
  },

  async setStatus(leadId: string, status: LeadDeliveryStatus): Promise<Lead> {
    await delay(10)
    const ctx = requireAuthContext()
    requirePermission(ctx, 'lead.update')
    const lead = requireLead(ctx, leadId)
    lead.deliveryStatus = status
    lead.updatedAt = new Date().toISOString()
    if (status === 'saved') lead.isSaved = true
    return lead
  },
}
