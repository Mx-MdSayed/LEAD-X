import type { Permission, Role } from '@/config/permissions'
import { roleHasPermission, hasRole as roleEquals } from '@/config/permissions'
import { seedData } from '@/data/seed'
import {
  getStoredToken,
  requireAuthContext,
  resolveSessionFromToken,
} from '@/services/session/context'

export const permissionService = {
  hasPermission(role: Role | null | undefined, permission: Permission): boolean {
    if (!role) return false
    return roleHasPermission(role, permission)
  },

  hasRole(role: Role | null | undefined, expected: Role): boolean {
    return roleEquals(role, expected)
  },

  /**
   * Session-aware business access check.
   * Returns false for foreign-tenant IDs without revealing existence.
   */
  canAccessBusiness(businessId: string, token?: string | null): boolean {
    try {
      const accessToken = token ?? getStoredToken()
      if (!accessToken) return false
      const session = resolveSessionFromToken(accessToken)
      if (!session) return false
      const business = seedData.businesses.find((b) => b.id === businessId)
      if (!business) return false
      return business.tenantId === session.tenant.id
    } catch {
      return false
    }
  },

  canAccess(permission: Permission): boolean {
    try {
      const ctx = requireAuthContext()
      return roleHasPermission(ctx.role, permission)
    } catch {
      return false
    }
  },
}
