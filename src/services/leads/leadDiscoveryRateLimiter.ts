/**
 * In-memory discovery rate limiter + request locking.
 * Prevents accidental duplicate provider calls from rapid UI clicks.
 */
const locks = new Map<string, number>()
const recentKeys = new Map<string, number>()

const LOCK_TTL_MS = 15_000
const IDEMPOTENCY_TTL_MS = 60_000

export const leadDiscoveryRateLimiter = {
  /** Returns false if another discovery is already in-flight for this key. */
  tryAcquire(lockKey: string): boolean {
    this.prune()
    if (locks.has(lockKey)) return false
    locks.set(lockKey, Date.now() + LOCK_TTL_MS)
    return true
  },

  release(lockKey: string): void {
    locks.delete(lockKey)
  },

  /** Returns existing request id marker if an identical request was recently completed/started. */
  findRecentRequest(requestKey: string): boolean {
    this.prune()
    return recentKeys.has(requestKey)
  },

  markRequest(requestKey: string): void {
    recentKeys.set(requestKey, Date.now() + IDEMPOTENCY_TTL_MS)
  },

  prune(): void {
    const now = Date.now()
    for (const [k, until] of locks) {
      if (until < now) locks.delete(k)
    }
    for (const [k, until] of recentKeys) {
      if (until < now) recentKeys.delete(k)
    }
  },

  /** Test helper */
  reset(): void {
    locks.clear()
    recentKeys.clear()
  },
}
