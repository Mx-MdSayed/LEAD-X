/**
 * Prompt 15 — Rate limiting + security events foundation.
 * Configurable limits; no invasive surveillance.
 */
import { seedData } from '@/data/seed'
import { AppError } from '@/lib/errors'
import type { ISODateString, UUID } from '@/types'

export type SecurityEventKind =
  | 'AUTH_FAILURE'
  | 'AUTHORIZATION_FAILURE'
  | 'RATE_LIMIT'
  | 'INVALID_INVITATION'
  | 'WEBHOOK_SECURITY_FAILURE'
  | 'SUSPICIOUS_BULK'
  | 'SYSTEM_ERROR'

export interface SecurityEvent {
  id: UUID
  tenantId: string | null
  userId: string | null
  kind: SecurityEventKind
  message: string
  metadata: Record<string, unknown> | null
  createdAt: ISODateString
}

export const rateLimitAdminConfig = {
  login: { windowMs: 60_000, max: 20 },
  invitation: { windowMs: 60_000, max: 10 },
  leadGeneration: { windowMs: 60_000, max: 30 },
  bulkOperations: { windowMs: 60_000, max: 10 },
  exports: { windowMs: 60_000, max: 10 },
  aiOperations: { windowMs: 60_000, max: 40 },
  billingActions: { windowMs: 60_000, max: 15 },
} as const

export type RateLimitBucket = keyof typeof rateLimitAdminConfig

const buckets = new Map<string, { count: number; resetAt: number }>()

function ensureSecurity() {
  if (!seedData.securityEvents) seedData.securityEvents = []
}

export const securityEventService = {
  record(input: {
    tenantId?: string | null
    userId?: string | null
    kind: SecurityEventKind
    message: string
    metadata?: Record<string, unknown> | null
  }): SecurityEvent {
    ensureSecurity()
    const event: SecurityEvent = {
      id: `sec_${crypto.randomUUID()}`,
      tenantId: input.tenantId ?? null,
      userId: input.userId ?? null,
      kind: input.kind,
      message: input.message,
      metadata: input.metadata ?? null,
      createdAt: new Date().toISOString(),
    }
    seedData.securityEvents.unshift(event)
    return event
  },

  listForOwner(limit = 100): SecurityEvent[] {
    ensureSecurity()
    return seedData.securityEvents.slice(0, limit)
  },

  reset(): void {
    ensureSecurity()
    seedData.securityEvents = []
  },
}

export const rateLimitService = {
  check(bucket: RateLimitBucket, key: string): { allowed: boolean; remaining: number } {
    const cfg = rateLimitAdminConfig[bucket]
    const mapKey = `${bucket}:${key}`
    const now = Date.now()
    let entry = buckets.get(mapKey)
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + cfg.windowMs }
      buckets.set(mapKey, entry)
    }
    if (entry.count >= cfg.max) {
      securityEventService.record({
        kind: 'RATE_LIMIT',
        message: `Rate limit exceeded for ${bucket}`,
        metadata: { key: mapKey },
      })
      return { allowed: false, remaining: 0 }
    }
    entry.count += 1
    return { allowed: true, remaining: Math.max(0, cfg.max - entry.count) }
  },

  require(bucket: RateLimitBucket, key: string): void {
    const result = this.check(bucket, key)
    if (!result.allowed) {
      throw new AppError('Too many requests. Please try again shortly.', {
        code: 'rate_limited',
        status: 429,
      })
    }
  },

  reset(): void {
    buckets.clear()
  },
}
