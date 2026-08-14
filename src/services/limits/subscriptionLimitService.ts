import { getPlanById } from '@/config/plans'
import { seedData } from '@/data/seed'

export interface LimitCheckResult {
  allowed: boolean
  reason?: string
  limit?: number | null
  current?: number
}

/**
 * Subscription limit checks — mock plan config for Prompt 02.
 * Payment gateway not integrated yet.
 */
export const subscriptionLimitService = {
  async canCreateBusiness(tenantId: string): Promise<LimitCheckResult> {
    const subscription = seedData.subscriptions.find((s) => s.tenantId === tenantId)
    const plan = subscription ? getPlanById(subscription.planId) : getPlanById('trial')
    const current = seedData.businesses.filter(
      (b) => b.tenantId === tenantId && b.status === 'active',
    ).length
    const limit = plan.activeBusinessLimit
    if (limit === null) {
      return { allowed: true, limit: null, current }
    }
    if (current >= limit) {
      return {
        allowed: false,
        limit,
        current,
        reason: `Your ${plan.name} plan allows ${limit} active business${limit === 1 ? '' : 'es'}. Archive a business or upgrade your plan.`,
      }
    }
    return { allowed: true, limit, current }
  },

  async canCreateCampaign(tenantId: string): Promise<LimitCheckResult> {
    const subscription = seedData.subscriptions.find((s) => s.tenantId === tenantId)
    const plan = subscription ? getPlanById(subscription.planId) : getPlanById('trial')
    const current = seedData.campaigns.filter(
      (c) => c.tenantId === tenantId && c.status === 'active',
    ).length
    const limit = plan.activeCampaignLimit
    if (current >= limit) {
      return {
        allowed: false,
        limit,
        current,
        reason:
          "You've reached your active campaign limit. Upgrade your plan or pause an existing campaign.",
      }
    }
    return { allowed: true, limit, current }
  },

  async canAddTeamMember(tenantId: string): Promise<LimitCheckResult> {
    const subscription = seedData.subscriptions.find((s) => s.tenantId === tenantId)
    const plan = subscription ? getPlanById(subscription.planId) : getPlanById('trial')
    const current = seedData.members.filter(
      (m) => m.tenantId === tenantId && (m.status === 'active' || m.status === 'invited'),
    ).length
    const pendingInvites = seedData.invitations.filter(
      (i) => i.tenantId === tenantId && i.status === 'pending',
    ).length
    const total = current + pendingInvites
    const limit = plan.teamMemberLimit
    if (total >= limit) {
      return {
        allowed: false,
        limit,
        current: total,
        reason: `Your ${plan.name} plan allows ${limit} team member${limit === 1 ? '' : 's'}.`,
      }
    }
    return { allowed: true, limit, current: total }
  },
}
