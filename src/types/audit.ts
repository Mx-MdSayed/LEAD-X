import type { ISODateString, UUID } from './common'

export const AUDIT_ACTIONS = {
  USER_REGISTERED: 'user.registered',
  USER_LOGIN: 'user.login',
  USER_LOGOUT: 'user.logout',
  BUSINESS_CREATED: 'business.created',
  BUSINESS_UPDATED: 'business.updated',
  BUSINESS_ARCHIVED: 'business.archived',
  BUSINESS_RESTORED: 'business.restored',
  BUSINESS_PAUSED: 'business.paused',
  BUSINESS_RESUMED: 'business.resumed',
  BUSINESS_SWITCHED: 'business.switched',
  BUSINESS_MEMBER_ADDED: 'business.member_added',
  BUSINESS_MEMBER_REMOVED: 'business.member_removed',
  LEAD_CAMPAIGN_LINKED: 'lead.campaign_linked',
  CAMPAIGN_CREATED: 'campaign.created',
  CAMPAIGN_UPDATED: 'campaign.updated',
  CAMPAIGN_ACTIVATED: 'campaign.activated',
  CAMPAIGN_PAUSED: 'campaign.paused',
  CAMPAIGN_RESUMED: 'campaign.resumed',
  CAMPAIGN_DUPLICATED: 'campaign.duplicated',
  CAMPAIGN_ARCHIVED: 'campaign.archived',
  CAMPAIGN_RESTORED: 'campaign.restored',
  CAMPAIGN_AI_ANALYZED: 'campaign.ai_analyzed',
  CAMPAIGN_AI_REGENERATED: 'campaign.ai_regenerated',
  CAMPAIGN_TARGETING_EDITED: 'campaign.targeting_edited',
  LEAD_DISCOVERY_STARTED: 'lead.discovery_started',
  LEAD_DISCOVERY_COMPLETED: 'lead.discovery_completed',
  LEAD_DISCOVERY_FAILED: 'lead.discovery_failed',
  LEAD_VERIFICATION_STARTED: 'lead.verification_started',
  LEAD_VERIFICATION_COMPLETED: 'lead.verification_completed',
  LEAD_VERIFICATION_FAILED: 'lead.verification_failed',
  LEAD_VERIFICATION_REVERIFIED: 'lead.verification_reverified',
  LEAD_VERIFICATION_EXPIRED: 'lead.verification_expired',
  LEAD_VERIFICATION_REVIEWED: 'lead.verification_reviewed',
  LEAD_VERIFICATION_OVERRIDE: 'lead.verification_override',
  VERIFICATION_POLICY_CHANGED: 'verification.policy_changed',
  LEAD_QUALIFICATION_COMPLETED: 'lead.qualification_completed',
  LEAD_QUALIFICATION_STARTED: 'lead.qualification_started',
  LEAD_QUALIFICATION_FAILED: 'lead.qualification_failed',
  LEAD_REQUALIFICATION: 'lead.requalification',
  QUALIFICATION_POLICY_CHANGED: 'qualification.policy_changed',
  AI_MODEL_CHANGED: 'ai.model_changed',
  LEAD_SCORE_OVERRIDE: 'lead.score_override',
  LEAD_REVIEW_SUBMITTED: 'lead.review_submitted',
  LEAD_DELIVERED: 'lead.delivered',
  LEAD_EXPORTED: 'lead.exported',
  CAMPAIGN_SCHEDULE_ENABLED: 'campaign.schedule_enabled',
  CAMPAIGN_SCHEDULE_CHANGED: 'campaign.schedule_changed',
  CAMPAIGN_SCHEDULE_PAUSED: 'campaign.schedule_paused',
  CAMPAIGN_SCHEDULE_RESUMED: 'campaign.schedule_resumed',
  CAMPAIGN_MANUAL_RUN: 'campaign.manual_run',
  CAMPAIGN_SCHEDULED_RUN: 'campaign.scheduled_run',
  CREDITS_RESERVED: 'credits.reserved',
  CREDITS_CONSUMED: 'credits.consumed',
  CREDITS_RELEASED: 'credits.released',
  CREDITS_REFUNDED: 'credits.refunded',
  CREDITS_ALLOCATED: 'credits.allocated',
  CREDITS_ADJUSTED: 'credits.adjusted',
  SUBSCRIPTION_CHANGED: 'subscription.changed',
  PLAN_SELECTED: 'billing.plan_selected',
  CHECKOUT_STARTED: 'billing.checkout_started',
  PAYMENT_CREATED: 'billing.payment_created',
  PAYMENT_VERIFIED: 'billing.payment_verified',
  SUBSCRIPTION_ACTIVATED: 'billing.subscription_activated',
  SUBSCRIPTION_UPGRADED: 'billing.subscription_upgraded',
  SUBSCRIPTION_DOWNGRADED: 'billing.subscription_downgraded',
  SUBSCRIPTION_CANCELLED: 'billing.subscription_cancelled',
  CREDIT_TRANSACTION: 'credit.transaction',
  TEAM_INVITED: 'team.invited',
  TEAM_ROLE_CHANGED: 'team.role_changed',
  TEAM_MEMBER_SUSPENDED: 'team.member_suspended',
  TEAM_MEMBER_REMOVED: 'team.member_removed',
  TEAM_MEMBER_CHANGED: 'team.member_changed',
  PROFILE_UPDATED: 'profile.updated',
  TENANT_UPDATED: 'tenant.updated',
  PASSWORD_RESET_REQUESTED: 'password.reset_requested',
} as const

export type AuditAction = (typeof AUDIT_ACTIONS)[keyof typeof AUDIT_ACTIONS]

export interface AuditLog {
  id: UUID
  userId: UUID | null
  tenantId: UUID | null
  businessId: UUID | null
  action: AuditAction | string
  entityType: string
  entityId: UUID | null
  metadata: Record<string, unknown> | null
  timestamp: ISODateString
  ipAddress: string | null
}
