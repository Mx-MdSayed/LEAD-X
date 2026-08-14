import type { ISODateString, UUID } from './common'

export const LEAD_DELIVERY_STATUSES = {
  PENDING: 'pending',
  DELIVERED: 'delivered',
  VIEWED: 'viewed',
  SAVED: 'saved',
  EXPORTED: 'exported',
  ARCHIVED: 'archived',
} as const

export type LeadDeliveryStatus =
  (typeof LEAD_DELIVERY_STATUSES)[keyof typeof LEAD_DELIVERY_STATUSES]

export interface LeadDeliveryRecord {
  id: UUID
  tenantId: UUID
  businessId: UUID
  campaignId: UUID
  leadId: UUID
  scheduleJobId: UUID | null
  status: LeadDeliveryStatus
  deliveredAt: ISODateString | null
  viewedAt: ISODateString | null
  createdAt: ISODateString
  updatedAt: ISODateString
}

export interface DeliverBatchResult {
  delivered: number
  skipped: number
  leadIds: string[]
}
