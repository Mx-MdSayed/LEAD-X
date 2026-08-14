import type { VerificationSignalType } from '@/types'
import type { VerificationProvider } from './types'
import { MockVerificationProvider } from './mock'
import { verificationAdminConfig } from '@/config/verification'

export interface RegisteredVerificationProvider {
  id: string
  name: string
  provider: VerificationProvider
  signals: VerificationSignalType[]
  enabled: boolean
  costMode: 'FREE' | 'CREDIT_BASED'
  estimatedCredits: number
  rateLimitPerMinute: number
}

/**
 * VerificationProvider registry — secrets stay server-side; no hard-coding in main service.
 */
const registry = new Map<string, RegisteredVerificationProvider>()

function ensureDefaults() {
  if (registry.size > 0) return
  const mock = new MockVerificationProvider()
  registerInternal({
    id: 'mock_domain',
    name: 'Mock Domain Verification',
    provider: mock,
    signals: ['WEBSITE', 'BUSINESS_IDENTITY'],
    enabled: true,
    costMode: 'FREE',
    estimatedCredits: 0,
    rateLimitPerMinute: 120,
  })
  registerInternal({
    id: 'mock_email',
    name: 'Mock Email Validation',
    provider: mock,
    signals: ['EMAIL_FORMAT', 'EMAIL_DELIVERABILITY'],
    enabled: true,
    costMode: verificationAdminConfig.signalCostModes.EMAIL_DELIVERABILITY ?? 'CREDIT_BASED',
    estimatedCredits: 1,
    rateLimitPerMinute: 60,
  })
  registerInternal({
    id: 'mock_phone',
    name: 'Mock Phone Validation',
    provider: mock,
    signals: ['PHONE_FORMAT', 'PHONE_REACHABILITY'],
    enabled: true,
    costMode: verificationAdminConfig.signalCostModes.PHONE_REACHABILITY ?? 'CREDIT_BASED',
    estimatedCredits: 1,
    rateLimitPerMinute: 60,
  })
  registerInternal({
    id: 'mock_address',
    name: 'Mock Address/Location',
    provider: mock,
    signals: ['ADDRESS', 'LOCATION'],
    enabled: true,
    costMode: 'FREE',
    estimatedCredits: 0,
    rateLimitPerMinute: 120,
  })
}

function registerInternal(entry: RegisteredVerificationProvider) {
  registry.set(entry.id, entry)
}

export const verificationProviderRegistry = {
  register(entry: RegisteredVerificationProvider): void {
    registry.set(entry.id, entry)
  },

  get(id: string): RegisteredVerificationProvider | null {
    ensureDefaults()
    return registry.get(id) ?? null
  },

  list(): RegisteredVerificationProvider[] {
    ensureDefaults()
    return [...registry.values()]
  },

  enable(id: string): void {
    ensureDefaults()
    const entry = registry.get(id)
    if (entry) entry.enabled = true
  },

  disable(id: string): void {
    ensureDefaults()
    const entry = registry.get(id)
    if (entry) entry.enabled = false
  },

  supports(signal: VerificationSignalType): RegisteredVerificationProvider[] {
    ensureDefaults()
    return [...registry.values()].filter((e) => e.enabled && e.signals.includes(signal))
  },

  getCost(id: string): { costMode: 'FREE' | 'CREDIT_BASED'; estimatedCredits: number } {
    ensureDefaults()
    const entry = registry.get(id)
    if (!entry) return { costMode: 'FREE', estimatedCredits: 0 }
    return { costMode: entry.costMode, estimatedCredits: entry.estimatedCredits }
  },

  getRateLimit(id: string): number {
    ensureDefaults()
    return registry.get(id)?.rateLimitPerMinute ?? 0
  },

  /** Test helper */
  reset(): void {
    registry.clear()
  },
}

/** Extended provider interface helpers (Prompt 11 naming) */
export interface VerificationProviderAdapter {
  supports(signal: VerificationSignalType): boolean
  verify(signal: VerificationSignalType, payload: unknown): Promise<unknown>
  getCost(): { costMode: 'FREE' | 'CREDIT_BASED'; estimatedCredits: number }
  getRateLimit(): number
}

export function asAdapter(entry: RegisteredVerificationProvider): VerificationProviderAdapter {
  return {
    supports(signal) {
      return entry.enabled && entry.signals.includes(signal)
    },
    async verify() {
      return { status: 'UNKNOWN', evidence: 'Adapter verify delegated to check pipeline.' }
    },
    getCost() {
      return { costMode: entry.costMode, estimatedCredits: entry.estimatedCredits }
    },
    getRateLimit() {
      return entry.rateLimitPerMinute
    },
  }
}
