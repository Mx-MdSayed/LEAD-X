import type { Permission, Role } from '@/config/permissions'
import { roleHasPermission, hasRole as roleEquals, ROLE_PERMISSIONS } from '@/config/permissions'
import { seedData } from '@/data/seed'
import { AppError } from '@/lib/errors'
import {
  getStoredToken,
  requireAuthContext,
  resolveSessionFromToken,
  type RequestContext,
} from '@/services/session/context'
import { getWorkspaceSettingsSync } from '@/services/tenant/workspaceSettingsService'
import { securityEventService } from '@/services/security/securityEventService'

/**
 * Centralized permission checks (Prompt 02 + Prompt 15).
 * OWNER/ADMIN: tenant-wide businesses.
 * Others: assigned businesses when enforceBusinessScope or memberships exist.
 */
export const permissionService = {
  hasPermission(role: Role | null | undefined, permission: Permission): boolean {
    if (!role) return false
    return roleHasPermission(role, permission)
  },

  requirePermission(permission: Permission, ctx?: RequestContext): void {
    const c = ctx ?? requireAuthContext()
    if (!roleHasPermission(c.role, permission)) {
      securityEventService.record({
        tenantId: c.tenant.id,
        userId: c.user.id,
        kind: 'AUTHORIZATION_FAILURE',
        message: `Missing permission ${permission}`,
      })
      throw new AppError('You do not have permission to perform this action', {
        code: 'forbidden',
        status: 403,
      })
    }
  },

  getUserPermissions(role?: Role): Permission[] {
    const ctxRole = role ?? requireAuthContext().role
    return [...(ROLE_PERMISSIONS[ctxRole] ?? [])]
  },

  canPerform(
    permission: Permission,
    resource?: { businessId?: string; campaignId?: string; leadId?: string },
  ): boolean {
    try {
      const ctx = requireAuthContext()
      if (!roleHasPermission(ctx.role, permission)) return false
      if (resource?.leadId) return this.canAccessLead(resource.leadId)
      if (resource?.campaignId) return this.canAccessCampaign(resource.campaignId)
      if (resource?.businessId) return this.canAccessBusiness(resource.businessId)
      return true
    } catch {
      return false
    }
  },

  hasRole(role: Role | null | undefined, expected: Role): boolean {
    return roleEquals(role, expected)
  },

  canAccess(permission: Permission): boolean {
    try {
      const ctx = requireAuthContext()
      return roleHasPermission(ctx.role, permission)
    } catch {
      return false
    }
  },

  /**
   * Session-aware business access.
   * Foreign-tenant IDs return false without revealing existence.
   */
  canAccessBusiness(businessId: string, token?: string | null): boolean {
    try {
      const accessToken = token ?? getStoredToken()
      if (!accessToken) return false
      const session = resolveSessionFromToken(accessToken)
      if (!session) return false
      const business = seedData.businesses.find((b) => b.id === businessId)
      if (!business || business.deletedAt) return false
      if (business.tenantId !== session.tenant.id) return false

      const role = session.membership.role
      if (role === 'OWNER' || role === 'ADMIN' || session.user.isSuperAdmin) {
        return true
      }

      const memberships = (seedData.businessMembers ?? []).filter(
        (m) =>
          m.tenantId === session.tenant.id &&
          m.userId === session.user.id &&
          m.status === 'active',
      )
      const settings = getWorkspaceSettingsSync(session.tenant.id)
      if (memberships.length === 0) {
        // Enforce scope when configured; otherwise legacy allow-all within tenant
        return !settings.enforceBusinessScope
      }
      return memberships.some((m) => m.businessId === businessId)
    } catch {
      return false
    }
  },

  canAccessCampaign(campaignId: string): boolean {
    const campaign = seedData.campaigns.find((c) => c.id === campaignId)
    if (!campaign) return false
    return this.canAccessBusiness(campaign.businessId)
  },

  canAccessLead(leadId: string): boolean {
    const lead = seedData.leads.find((l) => l.id === leadId)
    if (!lead) return false
    return this.canAccessBusiness(lead.businessId)
  },

  /**
   * Bulk authorization — every resource must pass; mixed sets reject.
   */
  authorizeBulkBusinessIds(businessIds: string[]): { allowed: string[]; denied: string[] } {
    const allowed: string[] = []
    const denied: string[] = []
    for (const id of [...new Set(businessIds)]) {
      if (this.canAccessBusiness(id)) allowed.push(id)
      else denied.push(id)
    }
    return { allowed, denied }
  },

  authorizeBulkLeadIds(leadIds: string[]): { allowed: string[]; denied: string[] } {
    const allowed: string[] = []
    const denied: string[] = []
    for (const id of [...new Set(leadIds)]) {
      if (this.canAccessLead(id)) allowed.push(id)
      else denied.push(id)
    }
    if (denied.length > 0) {
      securityEventService.record({
        kind: 'SUSPICIOUS_BULK',
        message: 'Bulk operation included unauthorized lead ids',
        metadata: { deniedCount: denied.length },
      })
    }
    return { allowed, denied }
  },
}
