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
import { trustScoreService } from '@/services/verification/trustScoreService'
import { verificationPolicyService } from '@/services/verification/verificationPolicyService'
import { verificationReviewService } from '@/services/verification/verificationReviewService'
import { verificationProviderRegistry } from '@/services/verification/verificationProviderRegistry'
import { deliveryPolicyService } from '@/services/verification/deliveryPolicyService'
import { dataQualityReportService } from '@/services/verification/dataQualityReportService'
import { aiQualificationService } from '@/services/ai/aiQualificationService'
import { qualificationCreditService } from '@/services/ai/qualificationCreditService'
import { aiProviderRegistry } from '@/services/ai/aiProviderRegistry'
import { qualificationRuleEngine } from '@/services/ai/qualificationRuleEngine'
import { qualificationPolicyService } from '@/services/ai/qualificationPolicyService'
import { aiUsageService } from '@/services/ai/aiUsageService'
import { recommendedLeadsService } from '@/services/ai/recommendedLeadsService'
import { leadScoringService } from '@/services/scoring/leadScoringService'
import { campaignSchedulerService } from '@/services/scheduler/campaignSchedulerService'
import { schedulerLockService } from '@/services/scheduler/schedulerLock'
import { discoveryStrategyService } from '@/services/scheduler/discoveryStrategyService'
import { targetingSuggestionService } from '@/services/scheduler/targetingSuggestionService'
import { providerFallbackService } from '@/services/scheduler/providerFallbackService'
import { campaignAutomationService } from '@/services/automation/campaignAutomationService'
import { leadDeliveryService } from '@/services/delivery/leadDeliveryService'
import { notificationService } from '@/services/notifications/notificationService'
import { creditService } from '@/services/credits/creditService'
import { planLimitService } from '@/services/limits/planLimitService'
import { usageService } from '@/services/billing/usageService'
import { subscriptionBillingService } from '@/services/billing/subscriptionBillingService'
import { billingCheckoutService } from '@/services/billing/billingCheckoutService'
import { paymentWebhookService } from '@/services/billing/paymentWebhookService'
import { paymentProviderRegistry } from '@/services/payments/paymentProviderRegistry'
import { MockCreditService } from '@/services/credits/mock'
import {
  creditCheckService,
  creditUsageService,
} from '@/services/credits/creditCheckService'
import { MockNotificationService } from '@/services/notifications/mock'
import { MockAuditLogService } from '@/services/audit/mock'
import type { PaymentProvider } from '@/services/payments/types'
import { MockPaymentProvider } from '@/services/payments/mock'
import { RazorpayPaymentProvider } from '@/services/payments/razorpay'
import { tenantService } from '@/services/tenant/tenantService'
import { businessService } from '@/services/business/businessService'
import { leadCampaignService } from '@/services/leads/leadCampaignService'
import { analyticsService } from '@/services/analytics/analyticsService'
import { leadDiscoveryEngine } from '@/services/discovery/leadDiscoveryEngine'
import { discoveryProviderRegistry } from '@/services/discovery/discoveryProviderRegistry'
import { smartQueryBuilder } from '@/services/discovery/smartQueryBuilder'
import { csvImportService } from '@/services/discovery/csvImportService'
import { discoveryAnalyticsService } from '@/services/discovery/discoveryAnalyticsService'
import { leadSourceService } from '@/services/discovery/leadSourceService'
import { leadIdentityService } from '@/services/discovery/leadIdentityService'
import { keywordSynonymService } from '@/services/discovery/keywordSynonymService'
import { providerSelectionService } from '@/services/discovery/providerSelectionService'
import { teamService } from '@/services/team/teamService'
import { permissionService } from '@/services/permissions/permissionService'
import { subscriptionLimitService } from '@/services/limits/subscriptionLimitService'
import { campaignService } from '@/services/campaigns/campaignService'
import { workspaceSettingsService } from '@/services/tenant/workspaceSettingsService'
import {
  tenantAccessService,
  businessAccessService,
  campaignAccessService,
  leadAccessService,
  accessControl,
} from '@/services/access/accessServices'
import { securityEventService, rateLimitService } from '@/services/security/securityEventService'
import { platformTenantService } from '@/services/platform/platformTenantService'
import { leadExportService } from '@/services/leads/leadExportService'
// MockSubscriptionService replaced by subscriptionBillingService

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
  if (env.appEnv === 'production' && env.paymentProvider === 'mock') {
    throw new Error(
      'MockPaymentProvider cannot be used in production. Configure a real payment provider.',
    )
  }
  switch (env.paymentProvider) {
    case 'razorpay':
      return new RazorpayPaymentProvider()
    case 'stripe':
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
  workspaceSettings: workspaceSettingsService,
  tenantAccess: tenantAccessService,
  businessAccess: businessAccessService,
  campaignAccess: campaignAccessService,
  leadAccess: leadAccessService,
  accessControl,
  securityEvents: securityEventService,
  rateLimits: rateLimitService,
  platformTenants: platformTenantService,
  leadExport: leadExportService,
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
  trustScore: trustScoreService,
  verificationPolicies: verificationPolicyService,
  verificationReviews: verificationReviewService,
  verificationProviders: verificationProviderRegistry,
  deliveryPolicy: deliveryPolicyService,
  dataQuality: dataQualityReportService,
  qualification: aiQualificationService,
  qualificationCredits: qualificationCreditService,
  aiProviders: aiProviderRegistry,
  qualificationRules: qualificationRuleEngine,
  qualificationPolicies: qualificationPolicyService,
  aiUsage: aiUsageService,
  recommendedLeads: recommendedLeadsService,
  scoring: leadScoringService,
  scheduler: campaignSchedulerService,
  schedulerLock: schedulerLockService,
  discoveryStrategy: discoveryStrategyService,
  targetingSuggestions: targetingSuggestionService,
  providerFallback: providerFallbackService,
  automation: campaignAutomationService,
  delivery: leadDeliveryService,
  notificationService,
  creditService,
  planLimits: planLimitService,
  usage: usageService,
  billing: subscriptionBillingService,
  checkout: billingCheckoutService,
  paymentWebhooks: paymentWebhookService,
  paymentProviders: paymentProviderRegistry,
  credits: creditService,
  /** @deprecated prefer creditService */
  creditsLegacy: new MockCreditService(),
  subscription: subscriptionBillingService,
  notifications: new MockNotificationService(),
  audit: new MockAuditLogService(),
  payments: createPaymentProvider(),
  leadCampaigns: leadCampaignService,
  analytics: analyticsService,
  discoveryEngine: leadDiscoveryEngine,
  discoveryProviders: discoveryProviderRegistry,
  smartQuery: smartQueryBuilder,
  csvImport: csvImportService,
  discoveryAnalytics: discoveryAnalyticsService,
  leadSources: leadSourceService,
  leadIdentity: leadIdentityService,
  keywordSynonyms: keywordSynonymService,
  providerSelection: providerSelectionService,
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
  workspaceSettingsService,
  tenantAccessService,
  businessAccessService,
  campaignAccessService,
  leadAccessService,
  accessControl,
  securityEventService,
  rateLimitService,
  platformTenantService,
  leadExportService,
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
  creditService,
  subscriptionBillingService,
  billingCheckoutService,
}
