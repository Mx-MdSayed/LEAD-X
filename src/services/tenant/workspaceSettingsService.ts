/**
 * Prompt 15 — Workspace / tenant settings.
 */
import type { WorkspaceSettings } from '@/types'
import { seedData } from '@/data/seed'
import { AppError } from '@/lib/errors'
import {
  delay,
  requireAuthContext,
  requirePermission,
} from '@/services/session/context'
import { AUDIT_ACTIONS } from '@/types'

function ensure() {
  if (!seedData.workspaceSettings) seedData.workspaceSettings = []
}

export function getWorkspaceSettingsSync(tenantId: string): WorkspaceSettings {
  ensure()
  let row = seedData.workspaceSettings.find((s) => s.tenantId === tenantId)
  if (!row) {
    const tenant = seedData.tenants.find((t) => t.id === tenantId)
    const now = new Date().toISOString()
    row = {
      id: `ws_${tenantId}`,
      tenantId,
      displayName: tenant?.name ?? 'Workspace',
      logoUrl: tenant?.logoUrl ?? null,
      defaultTimezone: tenant?.defaultTimezone ?? 'Asia/Kolkata',
      defaultLeadQualityThreshold: 55,
      defaultNotificationEnabled: true,
      enforceBusinessScope: false,
      invitationExpiryDays: 7,
      createdAt: now,
      updatedAt: now,
    }
    seedData.workspaceSettings.unshift(row)
  }
  return row
}

export function getWorkspaceSettings(tenantId: string): WorkspaceSettings {
  return getWorkspaceSettingsSync(tenantId)
}

export const workspaceSettingsService = {
  async get(): Promise<WorkspaceSettings> {
    await delay(10)
    const ctx = requireAuthContext()
    requirePermission(ctx, 'settings.view')
    return getWorkspaceSettingsSync(ctx.tenant.id)
  },

  async update(
    patch: Partial<
      Pick<
        WorkspaceSettings,
        | 'displayName'
        | 'logoUrl'
        | 'defaultTimezone'
        | 'defaultLeadQualityThreshold'
        | 'defaultNotificationEnabled'
        | 'enforceBusinessScope'
        | 'invitationExpiryDays'
      >
    >,
  ): Promise<WorkspaceSettings> {
    await delay(20)
    const ctx = requireAuthContext()
    requirePermission(ctx, 'settings.update')
    const row = getWorkspaceSettingsSync(ctx.tenant.id)
    Object.assign(row, patch, { updatedAt: new Date().toISOString() })
    if (patch.displayName) {
      const tenant = seedData.tenants.find((t) => t.id === ctx.tenant.id)
      if (tenant) {
        tenant.name = patch.displayName
        tenant.updatedAt = row.updatedAt
      }
    }
    if (patch.defaultTimezone) {
      const tenant = seedData.tenants.find((t) => t.id === ctx.tenant.id)
      if (tenant) tenant.defaultTimezone = patch.defaultTimezone
    }
    if (patch.logoUrl !== undefined) {
      const tenant = seedData.tenants.find((t) => t.id === ctx.tenant.id)
      if (tenant) tenant.logoUrl = patch.logoUrl
    }
    seedData.auditLogs.unshift({
      id: `audit_${crypto.randomUUID()}`,
      userId: ctx.user.id,
      tenantId: ctx.tenant.id,
      businessId: null,
      action: AUDIT_ACTIONS.TENANT_UPDATED,
      entityType: 'workspace_settings',
      entityId: row.id,
      metadata: { ...patch },
      timestamp: row.updatedAt,
      ipAddress: null,
    })
    return row
  },
}

export function assertOwnerOrAdmin(ctx: { role: string }): void {
  if (ctx.role !== 'OWNER' && ctx.role !== 'ADMIN') {
    throw new AppError('Only OWNER or ADMIN can perform this action', {
      code: 'forbidden',
      status: 403,
    })
  }
}
