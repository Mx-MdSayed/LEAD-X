import { env } from '@/config/env'
import { authService } from '@/services/auth/authService'
import type { AIProvider } from '@/services/ai/types'
import { MockAIProvider } from '@/services/ai/mock'
import { OpenAIProvider } from '@/services/ai/openai'
import { aiCampaignBuilderService } from '@/services/ai/aiCampaignBuilderService'
import type { LeadDataProvider } from '@/services/leads/types'
import { MockLeadDataProvider } from '@/services/leads/mock'
import { MockVerificationProvider } from '@/services/verification/mock'
import { MockCreditService } from '@/services/credits/mock'
import { MockSubscriptionService } from '@/services/subscription/mock'
import { MockNotificationService } from '@/services/notifications/mock'
import { MockAuditLogService } from '@/services/audit/mock'
import type { PaymentProvider } from '@/services/payments/types'
import { MockPaymentProvider } from '@/services/payments/mock'
import { tenantService } from '@/services/tenant/tenantService'
import { businessService } from '@/services/business/businessService'
import { teamService } from '@/services/team/teamService'
import { permissionService } from '@/services/permissions/permissionService'
import { subscriptionLimitService } from '@/services/limits/subscriptionLimitService'
import { campaignService } from '@/services/campaigns/campaignService'

function createAIProvider(): AIProvider {
  switch (env.aiProvider) {
    case 'openai':
      return new OpenAIProvider()
    case 'mock':
    default:
      return new MockAIProvider()
  }
}

function createLeadProvider(): LeadDataProvider {
  switch (env.leadProvider) {
    case 'real-provider':
    case 'mock':
    default:
      return new MockLeadDataProvider()
  }
}

function createPaymentProvider(): PaymentProvider {
  switch (env.paymentProvider) {
    case 'stripe':
    case 'razorpay':
    case 'mock':
    default:
      return new MockPaymentProvider()
  }
}

export const services = {
  auth: authService,
  tenant: tenantService,
  businesses: businessService,
  campaigns: campaignService,
  team: teamService,
  permissions: permissionService,
  limits: subscriptionLimitService,
  aiBuilder: aiCampaignBuilderService,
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

export {
  authService,
  tenantService,
  businessService,
  campaignService,
  teamService,
  permissionService,
  subscriptionLimitService,
  aiCampaignBuilderService,
}
