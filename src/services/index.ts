import { env } from '@/config/env'
import type { AuthProvider } from '@/services/auth/types'
import { MockAuthProvider } from '@/services/auth/mock'
import type { AIProvider } from '@/services/ai/types'
import { MockAIProvider } from '@/services/ai/mock'
import type { LeadDataProvider } from '@/services/leads/types'
import { MockLeadDataProvider } from '@/services/leads/mock'
import { MockVerificationProvider } from '@/services/verification/mock'
import { MockCreditService } from '@/services/credits/mock'
import { MockSubscriptionService } from '@/services/subscription/mock'
import { MockNotificationService } from '@/services/notifications/mock'
import { MockAuditLogService } from '@/services/audit/mock'
import type { PaymentProvider } from '@/services/payments/types'
import { MockPaymentProvider } from '@/services/payments/mock'

function createAuthProvider(): AuthProvider {
  switch (env.authProvider) {
    case 'mock':
    default:
      return new MockAuthProvider()
  }
}

function createAIProvider(): AIProvider {
  switch (env.aiProvider) {
    case 'openai':
      // Production adapter will be added in a later prompt.
      return new MockAIProvider()
    case 'mock':
    default:
      return new MockAIProvider()
  }
}

function createLeadProvider(): LeadDataProvider {
  switch (env.leadProvider) {
    case 'real-provider':
      return new MockLeadDataProvider()
    case 'mock':
    default:
      return new MockLeadDataProvider()
  }
}

function createPaymentProvider(): PaymentProvider {
  switch (env.paymentProvider) {
    case 'stripe':
    case 'razorpay':
      return new MockPaymentProvider()
    case 'mock':
    default:
      return new MockPaymentProvider()
  }
}

export const services = {
  auth: createAuthProvider(),
  ai: createAIProvider(),
  leads: createLeadProvider(),
  verification: new MockVerificationProvider(),
  credits: new MockCreditService(),
  subscription: new MockSubscriptionService(),
  notifications: new MockNotificationService(),
  audit: new MockAuditLogService(),
  payments: createPaymentProvider(),
}

export type Services = typeof services
