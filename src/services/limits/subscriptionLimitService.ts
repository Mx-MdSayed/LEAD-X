import { getPlanById } from '@/config/plans'
import { seedData } from '@/data/seed'
import { planLimitService, type LimitCheckResult } from './planLimitService'

export type { LimitCheckResult }

/**
 * Subscription limit checks — server-side only.
 * Never trust frontend-submitted plan or usage values.
 */
export const subscriptionLimitService = {
  async canCreateBusiness(tenantId: string): Promise<LimitCheckResult> {
    return planLimitService.canUseFeature(tenantId, 'businesses')
  },

  async canCreateCampaign(tenantId: string): Promise<LimitCheckResult> {
    return planLimitService.canUseFeature(tenantId, 'campaigns')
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
    if (limit == null) {
      return { allowed: true, limit: null, current: total }
    }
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
