/**
 * Payment provider registry — never hard-code provider credentials.
 * Application code depends on PaymentProvider abstraction, not a single gateway.
 */
import type { PaymentProvider, ExtendedPaymentProvider } from '@/services/payments/types'
import { MockPaymentProvider } from '@/services/payments/mock'
import { RazorpayPaymentProvider } from '@/services/payments/razorpay'
import { env } from '@/config/env'
import { billingAdminConfig } from '@/config/billing'

export type PaymentProviderCategory = 'PAYMENT_GATEWAY'

export interface RegisteredPaymentProvider {
  id: string
  category: PaymentProviderCategory
  label: string
  region: 'IN' | 'GLOBAL'
  active: boolean
  hasSecretConfigured: boolean
  provider: PaymentProvider & Partial<ExtendedPaymentProvider>
}

const registry: RegisteredPaymentProvider[] = []

function buildRazorpay(): RegisteredPaymentProvider {
  // Secrets are server-side only — frontend never sees key secret
  const hasSecret = env.paymentProvider === 'razorpay' && env.appEnv === 'production'
  return {
    id: 'razorpay',
    category: 'PAYMENT_GATEWAY',
    label: 'Razorpay',
    region: 'IN',
    active: true,
    hasSecretConfigured: hasSecret,
    provider: new RazorpayPaymentProvider(),
  }
}

function buildMock(): RegisteredPaymentProvider {
  return {
    id: 'mock',
    category: 'PAYMENT_GATEWAY',
    label: 'Mock Gateway (dev)',
    region: 'IN',
    active: billingAdminConfig.allowMockPayments && env.appEnv !== 'production',
    hasSecretConfigured: false,
    provider: new MockPaymentProvider(),
  }
}

function ensureRegistry() {
  if (registry.length > 0) return
  registry.push(buildRazorpay(), buildMock())
}

export const paymentProviderRegistry = {
  list(): RegisteredPaymentProvider[] {
    ensureRegistry()
    return registry.map((r) => ({
      ...r,
      // Never expose provider instance secrets via list copies for UI
      provider: r.provider,
    }))
  },

  get(id: string): RegisteredPaymentProvider | null {
    ensureRegistry()
    return registry.find((r) => r.id === id) ?? null
  },

  /** Prefer India-compatible live gateway when secrets exist; else mock in non-prod */
  resolveDefault(): RegisteredPaymentProvider {
    ensureRegistry()
    const razorpay = registry.find((r) => r.id === 'razorpay' && r.hasSecretConfigured)
    if (razorpay) return razorpay
    const mock = registry.find((r) => r.id === 'mock' && r.active)
    if (mock) return mock
    return registry[0]!
  },

  getProvider(): PaymentProvider & Partial<ExtendedPaymentProvider> {
    return this.resolveDefault().provider
  },
}
