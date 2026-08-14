import type { ISODateString, UUID } from './common'

export const LEAD_DELIVERY_STATUSES = {
  PENDING: 'pending',
  DELIVERED: 'delivered',
  VIEWED: 'viewed',
  SAVED: 'saved',
  EXPORTED: 'exported',
  ARCHIVED: 'archived',
  /** Prompt 13 — REVIEW_FIRST delivery mode */
  REVIEW: 'review',
  REJECTED: 'rejected',
  FAILED: 'failed',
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
  /** Prompt 13 automation run linkage */
  automationRunId?: UUID | null
  qualityScore?: number | null
  trustScore?: number | null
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
