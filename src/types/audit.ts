import type { ISODateString, UUID } from './common'

export const AUDIT_ACTIONS = {
  USER_REGISTERED: 'user.registered',
  USER_LOGIN: 'user.login',
  USER_LOGOUT: 'user.logout',
  BUSINESS_CREATED: 'business.created',
  BUSINESS_UPDATED: 'business.updated',
  BUSINESS_ARCHIVED: 'business.archived',
  BUSINESS_RESTORED: 'business.restored',
  BUSINESS_SWITCHED: 'business.switched',
  CAMPAIGN_CREATED: 'campaign.created',
  CAMPAIGN_UPDATED: 'campaign.updated',
  CAMPAIGN_ACTIVATED: 'campaign.activated',
  CAMPAIGN_PAUSED: 'campaign.paused',
  LEAD_EXPORTED: 'lead.exported',
  SUBSCRIPTION_CHANGED: 'subscription.changed',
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
