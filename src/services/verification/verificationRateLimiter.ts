/**
 * Verification rate limiter — per-user, per-tenant, concurrency.
 */
const userHits = new Map<string, number[]>()
const tenantHits = new Map<string, number[]>()
const inFlight = new Set<string>()

function prune(map: Map<string, number[]>, windowMs: number) {
  const now = Date.now()
  for (const [k, arr] of map) {
    const next = arr.filter((t) => now - t < windowMs)
    if (next.length) map.set(k, next)
    else map.delete(k)
  }
}

export const verificationRateLimiter = {
  tryAcquire(input: {
    userId: string
    tenantId: string
    leadId: string
    userLimitPerMinute: number
    tenantLimitPerMinute: number
    maxConcurrency: number
  }): { ok: true } | { ok: false; reason: string } {
    prune(userHits, 60_000)
    prune(tenantHits, 60_000)

    if (inFlight.has(input.leadId)) {
      return { ok: false, reason: 'Verification already in progress for this lead.' }
    }
    if (inFlight.size >= input.maxConcurrency) {
      return { ok: false, reason: 'Verification concurrency limit reached. Try again shortly.' }
    }

    const userCount = userHits.get(input.userId)?.length ?? 0
    if (userCount >= input.userLimitPerMinute) {
      return { ok: false, reason: 'Per-user verification rate limit reached.' }
    }
    const tenantCount = tenantHits.get(input.tenantId)?.length ?? 0
    if (tenantCount >= input.tenantLimitPerMinute) {
      return { ok: false, reason: 'Per-tenant verification rate limit reached.' }
    }

    inFlight.add(input.leadId)
    const now = Date.now()
    userHits.set(input.userId, [...(userHits.get(input.userId) ?? []), now])
    tenantHits.set(input.tenantId, [...(tenantHits.get(input.tenantId) ?? []), now])
    return { ok: true }
  },

  release(leadId: string): void {
    inFlight.delete(leadId)
  },

  reset(): void {
    userHits.clear()
    tenantHits.clear()
    inFlight.clear()
  },
}
