/**
 * Prompt 15 — Platform owner tenant administration.
 * Customer OWNER must never call these; isSuperAdmin only.
 */
import type { Tenant, TenantStatus } from '@/types'
import { seedData } from '@/data/seed'
import { AppError } from '@/lib/errors'
import { delay, requireAuthContext } from '@/services/session/context'
import { AUDIT_ACTIONS } from '@/types'
import { securityEventService } from '@/services/security/securityEventService'

function requirePlatformOwner() {
  const ctx = requireAuthContext()
  if (!ctx.user.isSuperAdmin) {
    securityEventService.record({
      userId: ctx.user.id,
      tenantId: ctx.tenant.id,
      kind: 'AUTHORIZATION_FAILURE',
      message: 'Non-platform user attempted platform tenant admin',
    })
    throw new AppError('Forbidden', { code: 'forbidden', status: 403 })
  }
  return ctx
}

export const platformTenantService = {
  async listTenants(): Promise<Tenant[]> {
    await delay(15)
    requirePlatformOwner()
    return [...seedData.tenants]
  },

  async setTenantStatus(tenantId: string, status: TenantStatus): Promise<Tenant> {
    await delay(20)
    const ctx = requirePlatformOwner()
    const tenant = seedData.tenants.find((t) => t.id === tenantId)
    if (!tenant) {
      throw new AppError('Tenant not found', { code: 'not_found', status: 404 })
    }
    const previous = tenant.status
    tenant.status = status
    tenant.updatedAt = new Date().toISOString()
    seedData.auditLogs.unshift({
      id: `audit_${crypto.randomUUID()}`,
      userId: ctx.user.id,
      tenantId: tenant.id,
      businessId: null,
      action: AUDIT_ACTIONS.TENANT_UPDATED,
      entityType: 'tenant',
      entityId: tenant.id,
      metadata: { from: previous, to: status, platform: true },
      timestamp: tenant.updatedAt,
      ipAddress: null,
    })
    return tenant
  },

  async suspendTenant(tenantId: string): Promise<Tenant> {
    return this.setTenantStatus(tenantId, 'suspended')
  },

  async reactivateTenant(tenantId: string): Promise<Tenant> {
    return this.setTenantStatus(tenantId, 'active')
  },
}
