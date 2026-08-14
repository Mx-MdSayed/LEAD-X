import type { ISODateString, UUID } from './common'

export const AUDIT_ACTIONS = {
  USER_REGISTERED: 'user.registered',
  USER_LOGIN: 'user.login',
  USER_LOGOUT: 'user.logout',
  BUSINESS_CREATED: 'business.created',
  BUSINESS_UPDATED: 'business.updated',
  CAMPAIGN_CREATED: 'campaign.created',
  CAMPAIGN_UPDATED: 'campaign.updated',
  CAMPAIGN_ACTIVATED: 'campaign.activated',
  CAMPAIGN_PAUSED: 'campaign.paused',
  LEAD_EXPORTED: 'lead.exported',
  SUBSCRIPTION_CHANGED: 'subscription.changed',
  CREDIT_TRANSACTION: 'credit.transaction',
  TEAM_MEMBER_CHANGED: 'team.member_changed',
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
