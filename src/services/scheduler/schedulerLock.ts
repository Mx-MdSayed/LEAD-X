/**
 * Distributed/safe locking abstraction for scheduler workers.
 * In-memory for V1 single-worker mock; replace with Redis/DB lock later.
 */

const locks = new Map<string, { owner: string; expiresAt: number }>()

export interface LockHandle {
  key: string
  owner: string
  release: () => void
}

export const schedulerLockService = {
  async acquire(
    key: string,
    options?: { ttlMs?: number; owner?: string },
  ): Promise<LockHandle | null> {
    const now = Date.now()
    const existing = locks.get(key)
    if (existing && existing.expiresAt > now) return null
    const owner = options?.owner ?? `worker_${crypto.randomUUID()}`
    const ttlMs = options?.ttlMs ?? 120_000
    locks.set(key, { owner, expiresAt: now + ttlMs })
    return {
      key,
      owner,
      release: () => {
        const cur = locks.get(key)
        if (cur?.owner === owner) locks.delete(key)
      },
    }
  },

  async withLock<T>(
    key: string,
    fn: () => Promise<T>,
    options?: { ttlMs?: number },
  ): Promise<T | null> {
    const handle = await this.acquire(key, options)
    if (!handle) return null
    try {
      return await fn()
    } finally {
      handle.release()
    }
  },

  reset(): void {
    locks.clear()
  },
}
