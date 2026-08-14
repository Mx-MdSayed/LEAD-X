import type { CreateNotificationInput, NotificationService } from './types'
import type { Notification } from '@/types'
import { seedData } from '@/data/seed'
import { AppError } from '@/lib/errors'

export class MockNotificationService implements NotificationService {
  async list(userId: string): Promise<Notification[]> {
    return seedData.notifications.filter((n) => n.userId === userId)
  }

  async create(input: CreateNotificationInput): Promise<Notification> {
    const now = new Date().toISOString()
    const notification: Notification = {
      id: `notif_${crypto.randomUUID()}`,
      tenantId: input.tenantId,
      userId: input.userId,
      type: input.type,
      title: input.title,
      body: input.body,
      href: input.href ?? null,
      readAt: null,
      metadata: input.metadata ?? null,
      channel: 'in_app',
      createdAt: now,
      updatedAt: now,
    }
    seedData.notifications.unshift(notification)
    return notification
  }

  async markRead(notificationId: string): Promise<Notification> {
    const item = seedData.notifications.find((n) => n.id === notificationId)
    if (!item) {
      throw new AppError('Notification not found', { code: 'not_found', status: 404 })
    }
    item.readAt = new Date().toISOString()
    item.updatedAt = item.readAt
    return item
  }

  async markAllRead(userId: string): Promise<void> {
    const now = new Date().toISOString()
    seedData.notifications
      .filter((n) => n.userId === userId && !n.readAt)
      .forEach((n) => {
        n.readAt = now
        n.updatedAt = now
      })
  }
}
