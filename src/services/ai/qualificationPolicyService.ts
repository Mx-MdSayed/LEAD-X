import type {
  AiClassification,
  QualificationPolicy,
  QualificationStrictness,
  QualificationWeight,
  QualityFactor,
} from '@/types'
import { AUDIT_ACTIONS } from '@/types'
import { seedData } from '@/data/seed'
import { AppError } from '@/lib/errors'
import {
  DEFAULT_FACTOR_WEIGHTS,
  normalizeFactorWeights,
  qualificationAdminConfig,
} from '@/config/qualification'
import {
  delay,
  requireAuthContext,
  requirePermission,
} from '@/services/session/context'

function ensure() {
  if (!seedData.qualificationPolicies) seedData.qualificationPolicies = []
  if (!seedData.qualificationWeights) seedData.qualificationWeights = []
}

/**
 * Campaign qualification policies + weights.
 */
export const qualificationPolicyService = {
  resolve(input: {
    tenantId: string
    businessId: string
    campaignId: string
  }): QualificationPolicy {
    ensure()
    const exact = seedData.qualificationPolicies.find(
      (p) => p.tenantId === input.tenantId && p.campaignId === input.campaignId,
    )
    if (exact) return exact
    const biz = seedData.qualificationPolicies.find(
      (p) =>
        p.tenantId === input.tenantId &&
        p.businessId === input.businessId &&
        p.campaignId == null,
    )
    if (biz) return biz
    return this.defaultPolicy(input.tenantId, input.businessId, input.campaignId)
  },

  defaultPolicy(
    tenantId: string,
    businessId: string,
    campaignId: string | null,
  ): QualificationPolicy {
    const now = new Date().toISOString()
    return {
      id: 'qpol_default',
      tenantId,
      businessId,
      campaignId,
      name: 'Default Balanced',
      minimumTrustScore: 50,
      minimumQualityScore: 55,
      allowedClassifications: ['HIGH', 'MEDIUM', 'LOW', 'REVIEW'],
      requireVerification: false,
      requireContact: false,
      requireLocationMatch: false,
      strictness: qualificationAdminConfig.defaultStrictness,
      createdAt: now,
      updatedAt: now,
    }
  },

  async list(campaignId?: string): Promise<QualificationPolicy[]> {
    await delay(10)
    ensure()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'lead.view')
    return seedData.qualificationPolicies.filter(
      (p) =>
        p.tenantId === ctx.tenant.id && (!campaignId || p.campaignId === campaignId),
    )
  },

  async upsert(input: {
    id?: string
    campaignId?: string | null
    businessId?: string | null
    name: string
    minimumTrustScore: number
    minimumQualityScore: number
    allowedClassifications: AiClassification[]
    requireVerification: boolean
    requireContact: boolean
    requireLocationMatch: boolean
    strictness?: QualificationStrictness
  }): Promise<QualificationPolicy> {
    await delay(15)
    ensure()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'campaign.update')
    const now = new Date().toISOString()
    if (input.id) {
      const existing = seedData.qualificationPolicies.find(
        (p) => p.id === input.id && p.tenantId === ctx.tenant.id,
      )
      if (!existing) throw new AppError('Policy not found', { code: 'not_found', status: 404 })
      Object.assign(existing, { ...input, updatedAt: now })
      seedData.auditLogs.unshift({
        id: `audit_${crypto.randomUUID()}`,
        userId: ctx.user.id,
        tenantId: ctx.tenant.id,
        businessId: existing.businessId,
        action: AUDIT_ACTIONS.QUALIFICATION_POLICY_CHANGED,
        entityType: 'qualification_policy',
        entityId: existing.id,
        metadata: { name: existing.name },
        timestamp: now,
        ipAddress: null,
      })
      return existing
    }
    const row: QualificationPolicy = {
      id: `qpol_${crypto.randomUUID()}`,
      tenantId: ctx.tenant.id,
      businessId: input.businessId ?? null,
      campaignId: input.campaignId ?? null,
      name: input.name,
      minimumTrustScore: input.minimumTrustScore,
      minimumQualityScore: input.minimumQualityScore,
      allowedClassifications: input.allowedClassifications,
      requireVerification: input.requireVerification,
      requireContact: input.requireContact,
      requireLocationMatch: input.requireLocationMatch,
      strictness: input.strictness ?? 'BALANCED',
      createdAt: now,
      updatedAt: now,
    }
    seedData.qualificationPolicies.unshift(row)
    seedData.auditLogs.unshift({
      id: `audit_${crypto.randomUUID()}`,
      userId: ctx.user.id,
      tenantId: ctx.tenant.id,
      businessId: row.businessId,
      action: AUDIT_ACTIONS.QUALIFICATION_POLICY_CHANGED,
      entityType: 'qualification_policy',
      entityId: row.id,
      metadata: { name: row.name, created: true },
      timestamp: now,
      ipAddress: null,
    })
    return row
  },

  ensureExamplePolicy(tenantId: string, campaignId: string, businessId: string): void {
    ensure()
    if (
      seedData.qualificationPolicies.some(
        (p) => p.tenantId === tenantId && p.campaignId === campaignId,
      )
    ) {
      return
    }
    const now = new Date().toISOString()
    seedData.qualificationPolicies.push({
      id: `qpol_example_${campaignId}`,
      tenantId,
      businessId,
      campaignId,
      name: 'Cosmetics Distributor — West Bengal',
      minimumTrustScore: 70,
      minimumQualityScore: 65,
      allowedClassifications: ['HIGH', 'MEDIUM'],
      requireVerification: true,
      requireContact: false,
      requireLocationMatch: true,
      strictness: 'BALANCED',
      createdAt: now,
      updatedAt: now,
    })
  },

  getWeights(campaignId?: string | null): Record<QualityFactor, number> {
    ensure()
    const rows = seedData.qualificationWeights.filter(
      (w) => w.active && (campaignId ? w.campaignId === campaignId : w.campaignId == null),
    )
    if (!rows.length) return normalizeFactorWeights(DEFAULT_FACTOR_WEIGHTS)
    const partial: Partial<Record<QualityFactor, number>> = {}
    for (const r of rows) partial[r.factor] = r.weight
    return normalizeFactorWeights(partial)
  },

  async setWeights(
    campaignId: string | null,
    weights: Partial<Record<QualityFactor, number>>,
  ): Promise<QualificationWeight[]> {
    await delay(10)
    ensure()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'campaign.update')
    const normalized = normalizeFactorWeights(weights)
    const now = new Date().toISOString()
    seedData.qualificationWeights = seedData.qualificationWeights.filter(
      (w) => !(w.tenantId === ctx.tenant.id && w.campaignId === campaignId),
    )
    const out: QualificationWeight[] = []
    for (const [factor, weight] of Object.entries(normalized)) {
      const row: QualificationWeight = {
        id: `qw_${crypto.randomUUID()}`,
        tenantId: ctx.tenant.id,
        campaignId,
        factor: factor as QualityFactor,
        weight,
        active: true,
        createdAt: now,
        updatedAt: now,
      }
      seedData.qualificationWeights.push(row)
      out.push(row)
    }
    return out
  },
}
