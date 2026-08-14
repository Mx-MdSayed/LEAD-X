import type { AuditAction, AuditLog } from '@/types'

export interface CreateAuditLogInput {
  userId?: string | null
  tenantId?: string | null
  businessId?: string | null
  action: AuditAction | string
  entityType: string
  entityId?: string | null
  metadata?: Record<string, unknown> | null
  ipAddress?: string | null
}

export interface AuditLogService {
  record(input: CreateAuditLogInput): Promise<AuditLog>
  list(filters?: {
    tenantId?: string
    userId?: string
    limit?: number
  }): Promise<AuditLog[]>
}
