import type {
  DeliveryPolicyMode,
  VerificationPolicy,
  VerificationSignalType,
} from '@/types'
import { AUDIT_ACTIONS } from '@/types'
import { seedData } from '@/data/seed'
import { AppError } from '@/lib/errors'
import {
  EXAMPLE_VERIFICATION_POLICIES,
  verificationAdminConfig,
} from '@/config/verification'
import {
  delay,
  requireAuthContext,
  requirePermission,
} from '@/services/session/context'

function ensure() {
  if (!seedData.verificationPolicies) seedData.verificationPolicies = []
}

/**
 * Configurable verification policies per business/campaign.
 * Score threshold alone does not determine VERIFIED — required signals matter.
 */
export const verificationPolicyService = {
  async list(filters?: {
    businessId?: string | null
    campaignId?: string | null
  }): Promise<VerificationPolicy[]> {
    await delay(10)
    ensure()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'lead.view')
    return seedData.verificationPolicies.filter((p) => {
      if (p.tenantId !== ctx.tenant.id) return false
      if (filters?.campaignId && p.campaignId !== filters.campaignId) return false
      if (filters?.businessId && p.businessId !== filters.businessId && p.businessId != null) {
        return false
      }
      return true
    })
  },

  async getForCampaign(campaignId: string): Promise<VerificationPolicy | null> {
    await delay(5)
    ensure()
    const ctx = requireAuthContext()
    const campaign = seedData.campaigns.find((c) => c.id === campaignId)
    if (!campaign || campaign.tenantId !== ctx.tenant.id) return null
    const exact = seedData.verificationPolicies.find(
      (p) => p.tenantId === ctx.tenant.id && p.campaignId === campaignId,
    )
    if (exact) return exact
    const biz = seedData.verificationPolicies.find(
      (p) =>
        p.tenantId === ctx.tenant.id &&
        p.businessId === campaign.businessId &&
        p.campaignId == null,
    )
    return biz ?? null
  },

  resolvePolicy(input: {
    tenantId: string
    businessId: string
    campaignId?: string | null
  }): {
    minimumScore: number
    requiredSignals: VerificationSignalType[]
    optionalSignals: VerificationSignalType[]
    deliveryPolicy: DeliveryPolicyMode
    policyId: string | null
  } {
    ensure()
    const exact = input.campaignId
      ? seedData.verificationPolicies.find(
          (p) => p.tenantId === input.tenantId && p.campaignId === input.campaignId,
        )
      : null
    const biz = seedData.verificationPolicies.find(
      (p) =>
        p.tenantId === input.tenantId &&
        p.businessId === input.businessId &&
        p.campaignId == null,
    )
    const policy = exact ?? biz
    if (policy) {
      return {
        minimumScore: policy.minimumScore,
        requiredSignals: policy.requiredSignals,
        optionalSignals: policy.optionalSignals,
        deliveryPolicy: policy.deliveryPolicy,
        policyId: policy.id,
      }
    }
    return {
      minimumScore: verificationAdminConfig.minimumVerificationScore,
      requiredSignals: ['BUSINESS_IDENTITY'],
      optionalSignals: ['WEBSITE', 'PHONE_FORMAT', 'EMAIL_FORMAT', 'LOCATION'],
      deliveryPolicy: verificationAdminConfig.defaultDeliveryPolicy,
      policyId: null,
    }
  },

  async upsert(input: {
    id?: string
    businessId?: string | null
    campaignId?: string | null
    name: string
    minimumScore: number
    requiredSignals: VerificationSignalType[]
    optionalSignals: VerificationSignalType[]
    deliveryPolicy?: DeliveryPolicyMode
  }): Promise<VerificationPolicy> {
    await delay(20)
    ensure()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'campaign.update')
    const now = new Date().toISOString()
    if (input.id) {
      const existing = seedData.verificationPolicies.find(
        (p) => p.id === input.id && p.tenantId === ctx.tenant.id,
      )
      if (!existing) {
        throw new AppError('Policy not found', { code: 'not_found', status: 404 })
      }
      Object.assign(existing, {
        name: input.name,
        minimumScore: input.minimumScore,
        requiredSignals: input.requiredSignals,
        optionalSignals: input.optionalSignals,
        deliveryPolicy: input.deliveryPolicy ?? existing.deliveryPolicy,
        businessId: input.businessId ?? existing.businessId,
        campaignId: input.campaignId ?? existing.campaignId,
        updatedAt: now,
      })
      seedData.auditLogs.unshift({
        id: `audit_${crypto.randomUUID()}`,
        userId: ctx.user.id,
        tenantId: ctx.tenant.id,
        businessId: existing.businessId,
        action: AUDIT_ACTIONS.VERIFICATION_POLICY_CHANGED,
        entityType: 'verification_policy',
        entityId: existing.id,
        metadata: { name: existing.name },
        timestamp: now,
        ipAddress: null,
      })
      return existing
    }
    const row: VerificationPolicy = {
      id: `vpol_${crypto.randomUUID()}`,
      tenantId: ctx.tenant.id,
      businessId: input.businessId ?? null,
      campaignId: input.campaignId ?? null,
      name: input.name,
      minimumScore: input.minimumScore,
      requiredSignals: input.requiredSignals,
      optionalSignals: input.optionalSignals,
      deliveryPolicy: input.deliveryPolicy ?? verificationAdminConfig.defaultDeliveryPolicy,
      createdAt: now,
      updatedAt: now,
    }
    seedData.verificationPolicies.unshift(row)
    seedData.auditLogs.unshift({
      id: `audit_${crypto.randomUUID()}`,
      userId: ctx.user.id,
      tenantId: ctx.tenant.id,
      businessId: row.businessId,
      action: AUDIT_ACTIONS.VERIFICATION_POLICY_CHANGED,
      entityType: 'verification_policy',
      entityId: row.id,
      metadata: { name: row.name, created: true },
      timestamp: now,
      ipAddress: null,
    })
    return row
  },

  /** Seed example policies for demos — does not overwrite existing */
  ensureExamplePolicies(tenantId: string, businessId: string): void {
    ensure()
    for (const [key, example] of Object.entries(EXAMPLE_VERIFICATION_POLICIES)) {
      const exists = seedData.verificationPolicies.some(
        (p) => p.tenantId === tenantId && p.businessId === businessId && p.name === example.name,
      )
      if (exists) continue
      const now = new Date().toISOString()
      seedData.verificationPolicies.push({
        id: `vpol_example_${key}_${businessId}`,
        tenantId,
        businessId,
        campaignId: null,
        name: example.name,
        minimumScore: example.minimumScore,
        requiredSignals: [...example.requiredSignals],
        optionalSignals: [...example.optionalSignals],
        deliveryPolicy: example.deliveryPolicy,
        createdAt: now,
        updatedAt: now,
      })
    }
  },
}
