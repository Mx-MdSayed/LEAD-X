import type {
  Notification,
  NotificationChannel,
  NotificationPreferences,
  NotificationType,
} from '@/types'
import { seedData } from '@/data/seed'
import { AppError } from '@/lib/errors'
import { schedulerAdminConfig } from '@/config/scheduler'
import {
  delay,
  requireAuthContext,
  requirePermission,
} from '@/services/session/context'

function ensurePrefs() {
  if (!seedData.notificationPreferences) seedData.notificationPreferences = []
}

function defaultPrefs(userId: string, tenantId: string): NotificationPreferences {
  return {
    id: `npref_${userId}`,
    tenantId,
    userId,
    dailyLeadSummary: true,
    newLeadAlert: true,
    campaignFailureAlert: true,
    creditLowAlert: true,
    subscriptionAlert: true,
    timezone: 'Asia/Kolkata',
    updatedAt: new Date().toISOString(),
  }
}

/**
 * Multi-channel notification foundation.
 * V1: IN_APP fully functional. EMAIL architecture ready. SMS/WhatsApp gated.
 */
export const notificationService = {
  async getPreferences(userId?: string): Promise<NotificationPreferences> {
    await delay(10)
    ensurePrefs()
    const ctx = requireAuthContext()
    const uid = userId ?? ctx.user.id
    let prefs = seedData.notificationPreferences.find(
      (p) => p.userId === uid && p.tenantId === ctx.tenant.id,
    )
    if (!prefs) {
      prefs = defaultPrefs(uid, ctx.tenant.id)
      seedData.notificationPreferences.push(prefs)
    }
    return prefs
  },

  async updatePreferences(
    input: Partial<
      Omit<NotificationPreferences, 'id' | 'tenantId' | 'userId' | 'updatedAt'>
    >,
  ): Promise<NotificationPreferences> {
    await delay(15)
    const prefs = await this.getPreferences()
    Object.assign(prefs, input, { updatedAt: new Date().toISOString() })
    return prefs
  },

  async create(input: {
    tenantId: string
    userId: string
    type: NotificationType
    title: string
    body: string
    href?: string | null
    metadata?: Record<string, unknown> | null
    channel?: NotificationChannel
  }): Promise<Notification | null> {
    const channel = input.channel ?? 'in_app'
    if (channel === 'sms' || channel === 'whatsapp') {
      // Not implemented without explicit provider configuration
      return null
    }
    if (channel === 'email') {
      // Architecture ready — queue for future email provider; still mirror in-app when preferred
    }

    ensurePrefs()
    const prefs =
      seedData.notificationPreferences.find(
        (p) => p.userId === input.userId && p.tenantId === input.tenantId,
      ) ?? defaultPrefs(input.userId, input.tenantId)

    if (input.type === 'daily_lead_summary' && !prefs.dailyLeadSummary) return null
    if (input.type === 'new_leads_available' && !prefs.newLeadAlert) return null
    if (input.type === 'campaign_failure' && !prefs.campaignFailureAlert) return null
    if (
      (input.type === 'credit_low' || input.type === 'credits_exhausted') &&
      !prefs.creditLowAlert
    ) {
      return null
    }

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
      channel: channel === 'email' ? 'email' : 'in_app',
      createdAt: now,
      updatedAt: now,
    }
    seedData.notifications.unshift(notification)
    return notification
  },

  async listForCurrentUser(): Promise<Notification[]> {
    await delay(10)
    const ctx = requireAuthContext()
    requirePermission(ctx, 'settings.view')
    return seedData.notifications.filter(
      (n) => n.userId === ctx.user.id && n.tenantId === ctx.tenant.id,
    )
  },

  async notifyDailySummary(input: {
    tenantId: string
    userId: string
    campaignId: string
    campaignName: string
    newLeads: number
  }): Promise<void> {
    if (input.newLeads > 0) {
      await this.create({
        tenantId: input.tenantId,
        userId: input.userId,
        type: 'new_leads_available',
        title: 'New leads found',
        body: `${input.newLeads} new lead${input.newLeads === 1 ? '' : 's'} were found for ${input.campaignName}.`,
        href: `/app/leads/today?campaignId=${input.campaignId}`,
        metadata: { campaignId: input.campaignId, newLeads: input.newLeads },
      })
      await this.create({
        tenantId: input.tenantId,
        userId: input.userId,
        type: 'daily_lead_summary',
        title: 'LeadX Daily Lead Report',
        body: `Campaign: ${input.campaignName}. New leads: ${input.newLeads}. Open dashboard to view leads.`,
        href: `/app/leads/today?campaignId=${input.campaignId}`,
        metadata: { campaignId: input.campaignId, newLeads: input.newLeads, subject: 'LeadX Daily Lead Report' },
        channel: 'email',
      })
    } else {
      await this.create({
        tenantId: input.tenantId,
        userId: input.userId,
        type: 'daily_lead_summary',
        title: 'Daily lead search completed',
        body: `Today's lead search completed. No new matching leads were found for ${input.campaignName}.`,
        href: `/app/campaigns/${input.campaignId}/automation`,
        metadata: { campaignId: input.campaignId, newLeads: 0 },
      })
    }
  },

  async notifyAutomationCompleted(input: {
    tenantId: string
    userId: string
    campaignId: string
    campaignName: string
    discovered: number
    verified: number
    qualified: number
    delivered: number
    emailDigest?: boolean
  }): Promise<void> {
    const body = `Your daily lead generation is complete. ${input.discovered} leads discovered, ${input.verified} verified, ${input.qualified} qualified, ${input.delivered} delivered.`
    await this.create({
      tenantId: input.tenantId,
      userId: input.userId,
      type: 'automation_completed',
      title: 'Daily lead generation complete',
      body,
      href: `/app/leads/today?campaignId=${input.campaignId}`,
      metadata: { ...input },
    })
    if (input.delivered > 0) {
      await this.create({
        tenantId: input.tenantId,
        userId: input.userId,
        type: 'leads_ready',
        title: 'New leads ready',
        body: `${input.delivered} suitable lead${input.delivered === 1 ? '' : 's'} delivered for ${input.campaignName}.`,
        href: `/app/leads/today?campaignId=${input.campaignId}`,
        metadata: { campaignId: input.campaignId, delivered: input.delivered },
      })
    }
    if (input.emailDigest !== false) {
      await this.create({
        tenantId: input.tenantId,
        userId: input.userId,
        type: 'daily_lead_summary',
        title: 'LeadX Daily Lead Report',
        body: `Campaign: ${input.campaignName}\nNew Leads: ${input.delivered}\nVerified: ${input.verified}\nQualified: ${input.qualified}\nDelivered: ${input.delivered}`,
        href: `/app/leads/today?campaignId=${input.campaignId}`,
        metadata: {
          subject: 'LeadX Daily Lead Report',
          discovered: input.discovered,
          verified: input.verified,
          qualified: input.qualified,
          delivered: input.delivered,
          campaignId: input.campaignId,
          campaignName: input.campaignName,
        },
        channel: 'email',
      })
    }
  },

  async notifyAutomationFailed(input: {
    tenantId: string
    userId: string
    campaignId: string
    campaignName: string
    message: string
  }): Promise<void> {
    await this.create({
      tenantId: input.tenantId,
      userId: input.userId,
      type: 'automation_failed',
      title: 'Automation run failed',
      body: `${input.campaignName}: ${input.message}`,
      href: `/app/campaigns/${input.campaignId}/automation`,
      metadata: { campaignId: input.campaignId },
    })
  },

  async notifyLimitReached(input: {
    tenantId: string
    userId: string
    campaignId: string
    campaignName: string
    kind: 'daily' | 'monthly'
  }): Promise<void> {
    await this.create({
      tenantId: input.tenantId,
      userId: input.userId,
      type: 'limit_reached',
      title: 'Daily lead generation limit reached',
      body:
        input.kind === 'daily'
          ? `Daily lead generation limit reached for ${input.campaignName}.`
          : `Monthly lead limit reached for ${input.campaignName}.`,
      href: `/app/billing`,
      metadata: { campaignId: input.campaignId, kind: input.kind },
    })
  },

  async notifyCampaignFailure(input: {
    tenantId: string
    userId: string
    campaignId: string
    campaignName: string
    message: string
  }): Promise<void> {
    await this.create({
      tenantId: input.tenantId,
      userId: input.userId,
      type: 'campaign_failure',
      title: 'Automatic lead generation requires attention',
      body: `${input.campaignName}: ${input.message}`,
      href: `/app/campaigns/${input.campaignId}`,
      metadata: { campaignId: input.campaignId },
    })
  },

  async maybeNotifyLowCredits(tenantId: string, userId: string): Promise<void> {
    const account = seedData.creditAccounts.find((a) => a.tenantId === tenantId)
    if (!account) return
    const remaining =
      account.remainingCredits != null
        ? account.remainingCredits
        : account.monthlyLimit == null
          ? null
          : Math.max(0, account.monthlyLimit - account.usedCredits)
    const limit = account.monthlyLimit ?? account.remainingCredits
    if (remaining == null || limit == null || limit <= 0) return
    const ratio = remaining / limit
    if (ratio <= schedulerAdminConfig.lowCreditThresholdRatio) {
      await this.create({
        tenantId,
        userId,
        type: 'credit_low',
        title: 'Verification/AI credits running low',
        body: 'Your verification/AI credits are running low.',
        href: '/app/subscription',
        metadata: { remaining, ratio },
      })
    }
  },
}

export function requireNotificationAccess(): void {
  const ctx = requireAuthContext()
  if (!ctx) throw new AppError('Unauthorized', { code: 'unauthorized', status: 401 })
}
