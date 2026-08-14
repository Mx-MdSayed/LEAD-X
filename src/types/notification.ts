import type { ISODateString, Timestamps, UUID } from './common'

export const NOTIFICATION_TYPES = {
  NEW_LEADS_AVAILABLE: 'new_leads_available',
  CAMPAIGN_ACTIVATED: 'campaign_activated',
  CAMPAIGN_PAUSED: 'campaign_paused',
  CREDIT_LOW: 'credit_low',
  CREDITS_EXHAUSTED: 'credits_exhausted',
  SUBSCRIPTION_RENEWAL: 'subscription_renewal',
  PAYMENT_SUCCESS: 'payment_success',
  PAYMENT_FAILURE: 'payment_failure',
  SYSTEM: 'system',
} as const

export type NotificationType =
  (typeof NOTIFICATION_TYPES)[keyof typeof NOTIFICATION_TYPES]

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
}
