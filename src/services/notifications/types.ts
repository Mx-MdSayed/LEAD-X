import type { Notification, NotificationType } from '@/types'

export interface CreateNotificationInput {
  tenantId: string
  userId: string
  type: NotificationType
  title: string
  body: string
  href?: string | null
  metadata?: Record<string, unknown> | null
}

export interface NotificationService {
  list(userId: string): Promise<Notification[]>
  create(input: CreateNotificationInput): Promise<Notification>
  markRead(notificationId: string): Promise<Notification>
  markAllRead(userId: string): Promise<void>
}
