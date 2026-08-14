import { env } from '@/config/env'
import { authService } from '@/services/auth/authService'
import type { AIProvider } from '@/services/ai/types'
import { MockAIProvider } from '@/services/ai/mock'
import { OpenAIProvider } from '@/services/ai/openai'
import { aiCampaignBuilderService } from '@/services/ai/aiCampaignBuilderService'
import type { LeadDataProvider } from '@/services/leads/types'
import { createLeadDataProvider, getLeadDataProvider } from '@/services/leads/providerFactory'
import {
  leadDiscoveryService,
  leadDiscoveryJobService,
  leadService,
} from '@/services/leads/leadDiscoveryService'
import { leadNormalizationService } from '@/services/leads/leadNormalizationService'
import { leadDeduplicationService } from '@/services/leads/leadDeduplicationService'
import { MockVerificationProvider } from '@/services/verification/mock'
import {
  verificationQueueService,
  leadVerificationService,
} from '@/services/verification/verificationQueueService'
import { verificationRuleEngine } from '@/services/verification/verificationRuleEngine'
import { verificationScoreService } from '@/services/verification/verificationScoreService'
import { verificationCreditService } from '@/services/verification/verificationCreditService'
import { aiQualificationService } from '@/services/ai/aiQualificationService'
import { qualificationCreditService } from '@/services/ai/qualificationCreditService'
import { leadScoringService } from '@/services/scoring/leadScoringService'
import { campaignSchedulerService } from '@/services/scheduler/campaignSchedulerService'
import { schedulerLockService } from '@/services/scheduler/schedulerLock'
import { discoveryStrategyService } from '@/services/scheduler/discoveryStrategyService'
import { targetingSuggestionService } from '@/services/scheduler/targetingSuggestionService'
import { providerFallbackService } from '@/services/scheduler/providerFallbackService'
import { leadDeliveryService } from '@/services/delivery/leadDeliveryService'
import { notificationService } from '@/services/notifications/notificationService'
import { MockCreditService } from '@/services/credits/mock'
import {
  creditCheckService,
  creditUsageService,
} from '@/services/credits/creditCheckService'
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

function createPaymentProvider(): PaymentProvider {
  switch (env.paymentProvider) {
    case 'stripe':
    case 'razorpay':
    case 'mock':
    default:
      return new MockPaymentProvider()
  }
}

const leadProvider: LeadDataProvider = createLeadDataProvider()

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
  /** @deprecated prefer leadProvider / leadService */
  leads: leadProvider,
  leadProvider: getLeadDataProvider(),
  leadService,
  discovery: leadDiscoveryService,
  discoveryJobs: leadDiscoveryJobService,
  normalization: leadNormalizationService,
  deduplication: leadDeduplicationService,
  creditCheck: creditCheckService,
  creditUsage: creditUsageService,
  verification: new MockVerificationProvider(),
  verificationQueue: verificationQueueService,
  leadVerification: leadVerificationService,
  verificationRules: verificationRuleEngine,
  verificationScore: verificationScoreService,
  verificationCredits: verificationCreditService,
  qualification: aiQualificationService,
  qualificationCredits: qualificationCreditService,
  scoring: leadScoringService,
  scheduler: campaignSchedulerService,
  schedulerLock: schedulerLockService,
  discoveryStrategy: discoveryStrategyService,
  targetingSuggestions: targetingSuggestionService,
  providerFallback: providerFallbackService,
  delivery: leadDeliveryService,
  notificationService,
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
  leadDiscoveryService,
  leadDiscoveryJobService,
  leadService,
  creditCheckService,
  creditUsageService,
  verificationQueueService,
  leadVerificationService,
  verificationCreditService,
  aiQualificationService,
  qualificationCreditService,
  leadScoringService,
  campaignSchedulerService,
  leadDeliveryService,
  notificationService,
}
