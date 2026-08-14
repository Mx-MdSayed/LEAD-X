import type { AuditLogService, CreateAuditLogInput } from './types'
import type { AuditLog } from '@/types'
import { seedData } from '@/data/seed'

export class MockAuditLogService implements AuditLogService {
  async record(input: CreateAuditLogInput): Promise<AuditLog> {
    const entry: AuditLog = {
      id: `audit_${crypto.randomUUID()}`,
      userId: input.userId ?? null,
      tenantId: input.tenantId ?? null,
      businessId: input.businessId ?? null,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId ?? null,
      metadata: sanitizeMetadata(input.metadata),
      timestamp: new Date().toISOString(),
      ipAddress: input.ipAddress ?? null,
    }
    seedData.auditLogs.unshift(entry)
    return entry
  }

  async list(filters?: {
    tenantId?: string
    userId?: string
    limit?: number
  }): Promise<AuditLog[]> {
    let rows = [...seedData.auditLogs]
    if (filters?.tenantId) rows = rows.filter((r) => r.tenantId === filters.tenantId)
    if (filters?.userId) rows = rows.filter((r) => r.userId === filters.userId)
    return rows.slice(0, filters?.limit ?? 100)
  }
}

function sanitizeMetadata(
  metadata: Record<string, unknown> | null | undefined,
): Record<string, unknown> | null {
  if (!metadata) return null
  const blocked = new Set(['password', 'token', 'secret', 'apiKey', 'accessToken'])
  return Object.fromEntries(
    Object.entries(metadata).filter(([key]) => !blocked.has(key)),
  )
}
