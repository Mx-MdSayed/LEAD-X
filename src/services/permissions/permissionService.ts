import type { Permission, Role } from '@/config/permissions'
import { roleHasPermission, hasRole as roleEquals } from '@/config/permissions'
import { seedData } from '@/data/seed'
import {
  getStoredToken,
  requireAuthContext,
  resolveSessionFromToken,
} from '@/services/session/context'

/**
 * Centralized permission checks.
 * Tenant OWNER/ADMIN: all tenant businesses.
 * Other roles: only businesses with an active business_members assignment
 * (or all active businesses when no memberships exist yet — backward compatible).
 */
export const permissionService = {
  hasPermission(role: Role | null | undefined, permission: Permission): boolean {
    if (!role) return false
    return roleHasPermission(role, permission)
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
      // Backward compatible: if user has no business assignments yet, allow tenant businesses
      if (memberships.length === 0) return true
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
}
