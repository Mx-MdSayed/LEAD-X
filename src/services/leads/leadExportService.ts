/**
 * Prompt 15 — Lead export with permission + plan feature + quota checks.
 */
import { seedData } from '@/data/seed'
import { AppError } from '@/lib/errors'
import {
  delay,
  requireAuthContext,
  requirePermission,
  requireActiveTenantOperational,
} from '@/services/session/context'
import { permissionService } from '@/services/permissions/permissionService'
import { planLimitService } from '@/services/limits/planLimitService'
import { rateLimitService } from '@/services/security/securityEventService'
import { AUDIT_ACTIONS } from '@/types'
import { getPlanById, hasPlanFeature } from '@/config/plans'

export const leadExportService = {
  async exportLeads(leadIds: string[]): Promise<{
    exported: number
    csv: string
  }> {
    await delay(25)
    const ctx = requireAuthContext()
    requirePermission(ctx, 'lead.export')
    requireActiveTenantOperational(ctx)
    rateLimitService.require('exports', ctx.tenant.id)

    const unique = [...new Set(leadIds)]
    if (unique.length === 0) {
      throw new AppError('No leads selected', { code: 'validation_failed', status: 422 })
    }

    const authz = permissionService.authorizeBulkLeadIds(unique)
    if (authz.denied.length > 0) {
      throw new AppError('One or more leads are unavailable', {
        code: 'not_found',
        status: 404,
      })
    }

    const sub = seedData.subscriptions.find((s) => s.tenantId === ctx.tenant.id)
    if (sub) {
      const plan = getPlanById(sub.planId)
      const exportLimit = plan.limits.find((l) => l.feature === 'exports')
      const featureEnabled =
        exportLimit != null || hasPlanFeature(sub.planId, 'exports')
      if (!featureEnabled) {
        throw new AppError('Lead export is not included in your plan.', {
          code: 'forbidden',
          status: 403,
        })
      }
    }

    const quota = await planLimitService.canUseFeature(ctx.tenant.id, 'exports', unique.length)
    if (!quota.allowed) {
      throw new AppError(quota.reason ?? 'Export quota reached for your plan.', {
        code: 'forbidden',
        status: 403,
      })
    }

    const leads = seedData.leads.filter(
      (l) => authz.allowed.includes(l.id) && l.tenantId === ctx.tenant.id,
    )
    const header = 'id,company,contact,email,phone,businessId,campaignId,qualityScore'
    const rows = leads.map((l) =>
      [
        l.id,
        JSON.stringify(l.companyName ?? ''),
        JSON.stringify(l.contactName ?? ''),
        l.email ?? '',
        l.phone ?? '',
        l.businessId,
        l.campaignId ?? '',
        l.qualityScore ?? '',
      ].join(','),
    )
    const csv = [header, ...rows].join('\n')

    await planLimitService.recordUsage({
      tenantId: ctx.tenant.id,
      feature: 'exports',
      quantity: leads.length,
    })

    seedData.auditLogs.unshift({
      id: `audit_${crypto.randomUUID()}`,
      userId: ctx.user.id,
      tenantId: ctx.tenant.id,
      businessId: null,
      action: AUDIT_ACTIONS.LEAD_EXPORTED,
      entityType: 'lead_export',
      entityId: null,
      metadata: { count: leads.length },
      timestamp: new Date().toISOString(),
      ipAddress: null,
    })

    return { exported: leads.length, csv }
  },
}
