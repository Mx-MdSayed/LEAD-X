/**
 * Prompt 15 — Reusable resource access checks.
 * Always derive tenant from session; never trust client tenantId/businessId.
 * Unauthorized foreign resources → 404-style (not_found), not existence leaks.
 */
import { seedData } from '@/data/seed'
import { AppError } from '@/lib/errors'
import type { RequestContext } from '@/services/session/context'
import { requireAuthContext } from '@/services/session/context'
import { permissionService } from '@/services/permissions/permissionService'
import type { Permission } from '@/config/permissions'
import { ROLE_PERMISSIONS, roleHasPermission } from '@/config/permissions'

function notFound(entity = 'Resource'): never {
  throw new AppError(`${entity} not found`, { code: 'not_found', status: 404 })
}

export const tenantAccessService = {
  canAccessTenant(tenantId: string, ctx?: RequestContext): boolean {
    try {
      const c = ctx ?? requireAuthContext()
      // Platform APIs use isSuperAdmin separately — customer access never trusts
      // client tenantId and never grants cross-tenant via session alone.
      return c.tenant.id === tenantId && c.membership.status === 'active'
    } catch {
      return false
    }
  },

  requireTenant(tenantId: string, ctx?: RequestContext): void {
    const c = ctx ?? requireAuthContext()
    if (c.tenant.id !== tenantId || c.membership.status !== 'active') {
      notFound('Tenant')
    }
    if (c.tenant.status === 'suspended' || c.tenant.status === 'cancelled') {
      throw new AppError('Workspace is suspended', { code: 'forbidden', status: 403 })
    }
  },
}

export const businessAccessService = {
  canAccessBusiness(businessId: string, ctx?: RequestContext): boolean {
    return permissionService.canAccessBusiness(businessId, ctx?.accessToken)
  },

  requireBusiness(businessId: string, ctx?: RequestContext) {
    const c = ctx ?? requireAuthContext()
    const business = seedData.businesses.find((b) => b.id === businessId)
    if (!business || business.deletedAt) notFound('Business')
    if (business.tenantId !== c.tenant.id && !c.user.isSuperAdmin) notFound('Business')
    if (!permissionService.canAccessBusiness(businessId, c.accessToken)) {
      notFound('Business')
    }
    return business
  },
}

export const campaignAccessService = {
  canAccessCampaign(campaignId: string, ctx?: RequestContext): boolean {
    const campaign = seedData.campaigns.find((c) => c.id === campaignId)
    if (!campaign) return false
    const c = ctx ?? requireAuthContext()
    if (campaign.tenantId !== c.tenant.id && !c.user.isSuperAdmin) return false
    return businessAccessService.canAccessBusiness(campaign.businessId, c)
  },

  requireCampaign(campaignId: string, ctx?: RequestContext) {
    const c = ctx ?? requireAuthContext()
    const campaign = seedData.campaigns.find((x) => x.id === campaignId)
    if (!campaign) notFound('Campaign')
    if (campaign.tenantId !== c.tenant.id && !c.user.isSuperAdmin) notFound('Campaign')
    businessAccessService.requireBusiness(campaign.businessId, c)
    return campaign
  },
}

export const leadAccessService = {
  canAccessLead(leadId: string, ctx?: RequestContext): boolean {
    const lead = seedData.leads.find((l) => l.id === leadId)
    if (!lead) return false
    const c = ctx ?? requireAuthContext()
    if (lead.tenantId !== c.tenant.id && !c.user.isSuperAdmin) return false
    return businessAccessService.canAccessBusiness(lead.businessId, c)
  },

  requireLead(leadId: string, ctx?: RequestContext) {
    const c = ctx ?? requireAuthContext()
    const lead = seedData.leads.find((l) => l.id === leadId)
    if (!lead) notFound('Lead')
    if (lead.tenantId !== c.tenant.id && !c.user.isSuperAdmin) notFound('Lead')
    businessAccessService.requireBusiness(lead.businessId, c)
    return lead
  },
}

/**
 * Extended permission helpers used by domain services.
 */
export const accessControl = {
  hasPermission(ctx: RequestContext, permission: Permission): boolean {
    return roleHasPermission(ctx.role, permission)
  },

  requirePermission(ctx: RequestContext, permission: Permission): void {
    if (!roleHasPermission(ctx.role, permission)) {
      throw new AppError('You do not have permission to perform this action', {
        code: 'forbidden',
        status: 403,
      })
    }
  },

  getUserPermissions(ctx: RequestContext): Permission[] {
    return [...(ROLE_PERMISSIONS[ctx.role] ?? [])]
  },

  canPerform(permission: Permission, resource?: { businessId?: string; campaignId?: string; leadId?: string }): boolean {
    try {
      const ctx = requireAuthContext()
      if (!roleHasPermission(ctx.role, permission)) return false
      if (resource?.leadId) return leadAccessService.canAccessLead(resource.leadId, ctx)
      if (resource?.campaignId) return campaignAccessService.canAccessCampaign(resource.campaignId, ctx)
      if (resource?.businessId) return businessAccessService.canAccessBusiness(resource.businessId, ctx)
      return true
    } catch {
      return false
    }
  },

  /** Operational gates for suspended/expired tenants */
  assertTenantOperational(ctx: RequestContext): void {
    if (ctx.tenant.status === 'suspended' || ctx.tenant.status === 'cancelled') {
      throw new AppError('Workspace is suspended. Contact support or update billing.', {
        code: 'forbidden',
        status: 403,
      })
    }
  },
}
