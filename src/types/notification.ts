import type { ISODateString, Timestamps, UUID } from './common'

export const NOTIFICATION_TYPES = {
  NEW_LEADS_AVAILABLE: 'new_leads_available',
  DAILY_LEAD_SUMMARY: 'daily_lead_summary',
  CAMPAIGN_ACTIVATED: 'campaign_activated',
  CAMPAIGN_PAUSED: 'campaign_paused',
  CAMPAIGN_FAILURE: 'campaign_failure',
  CREDIT_LOW: 'credit_low',
  CREDITS_EXHAUSTED: 'credits_exhausted',
  SUBSCRIPTION_RENEWAL: 'subscription_renewal',
  PAYMENT_SUCCESS: 'payment_success',
  PAYMENT_FAILURE: 'payment_failure',
  VERIFICATION_COMPLETED: 'verification_completed',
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
