import type { ISODateString, Timestamps, UUID } from './common'

export const NOTIFICATION_TYPES = {
  NEW_LEADS_AVAILABLE: 'new_leads_available',
  DAILY_LEAD_SUMMARY: 'daily_lead_summary',
  CAMPAIGN_ACTIVATED: 'campaign_activated',
  CAMPAIGN_PAUSED: 'campaign_paused',
  CAMPAIGN_FAILURE: 'campaign_failure',
  LEADS_READY: 'leads_ready',
  AUTOMATION_COMPLETED: 'automation_completed',
  AUTOMATION_FAILED: 'automation_failed',
  LIMIT_REACHED: 'limit_reached',
  CREDIT_LOW: 'credit_low',
  CREDITS_EXHAUSTED: 'credits_exhausted',
  VERIFICATION_COMPLETED: 'verification_completed',
  PAYMENT_SUCCESSFUL: 'payment_successful',
  PAYMENT_FAILED: 'payment_failed',
  SUBSCRIPTION_ACTIVATED: 'subscription_activated',
  SUBSCRIPTION_RENEWED: 'subscription_renewed',
  TRIAL_ENDING: 'trial_ending',
  SUBSCRIPTION_ENDING: 'subscription_ending',
  PLAN_UPGRADED: 'plan_upgraded',
  PLAN_DOWNGRADED: 'plan_downgraded',
  CANCELLATION_CONFIRMED: 'cancellation_confirmed',
  SYSTEM: 'system',
} as const

export type NotificationType =
  (typeof NOTIFICATION_TYPES)[keyof typeof NOTIFICATION_TYPES]

export const NOTIFICATION_CHANNELS = {
  IN_APP: 'in_app',
  EMAIL: 'email',
  SMS: 'sms',
  WHATSAPP: 'whatsapp',
} as const

export type NotificationChannel =
  (typeof NOTIFICATION_CHANNELS)[keyof typeof NOTIFICATION_CHANNELS]

export interface Notification extends Timestamps {
  id: UUID
  tenantId: UUID
  userId: UUID
  type: NotificationType
  title: string
  body: string
  href: string | null
  readAt: ISODateString | null
  metadata: Record<string, unknown> | null
  channel: NotificationChannel
}

export interface NotificationPreferences {
  id: UUID
  tenantId: UUID
  userId: UUID
  dailyLeadSummary: boolean
  newLeadAlert: boolean
  campaignFailureAlert: boolean
  creditLowAlert: boolean
  subscriptionAlert: boolean
  timezone: string
  updatedAt: ISODateString
}
