import type { OnboardingState, OnboardingStep, Tenant, TenantMember, User } from '@/types'
import { seedData } from '@/data/seed'
import { AppError } from '@/lib/errors'
import {
  delay,
  requireAuthContext,
  requirePermission,
} from '@/services/session/context'
import { AUDIT_ACTIONS } from '@/types'

export interface TeamMemberView extends TenantMember {
  user: Pick<User, 'id' | 'fullName' | 'email' | 'avatarUrl' | 'status' | 'lastLoginAt'>
  businesses: Array<{ id: string; name: string; accessLevel: string | null }>
}

export const tenantService = {
  async getTenant(): Promise<Tenant> {
    await delay()
    const ctx = requireAuthContext()
    return ctx.tenant
  },

  async updateTenant(input: { name: string }): Promise<Tenant> {
    await delay()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'settings.update')
    if (ctx.role !== 'OWNER' && ctx.role !== 'ADMIN') {
      throw new AppError('Only owners or admins can rename the workspace', {
        code: 'forbidden',
        status: 403,
      })
    }
    const tenant = seedData.tenants.find((t) => t.id === ctx.tenant.id)
    if (!tenant) {
      throw new AppError('Tenant not found', { code: 'not_found', status: 404 })
    }
    tenant.name = input.name.trim()
    tenant.updatedAt = new Date().toISOString()
    seedData.auditLogs.unshift({
      id: `audit_${crypto.randomUUID()}`,
      userId: ctx.user.id,
      tenantId: tenant.id,
      businessId: null,
      action: AUDIT_ACTIONS.TENANT_UPDATED,
      entityType: 'tenant',
      entityId: tenant.id,
      metadata: { name: tenant.name },
      timestamp: tenant.updatedAt,
      ipAddress: null,
    })
    return tenant
  },

  async getMembers(): Promise<TeamMemberView[]> {
    await delay()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'team.view')
    return seedData.members
      .filter((m) => m.tenantId === ctx.tenant.id && m.status !== 'removed')
      .map((m) => {
        const user = seedData.users.find((u) => u.id === m.userId)
        const bizMemberships = (seedData.businessMembers ?? []).filter(
          (bm) =>
            bm.tenantId === ctx.tenant.id &&
            bm.userId === m.userId &&
            bm.status === 'active',
        )
        const businesses = bizMemberships.map((bm) => {
          const biz = seedData.businesses.find((b) => b.id === bm.businessId)
          return {
            id: bm.businessId,
            name: biz?.name ?? bm.businessId,
            accessLevel: bm.accessLevel ?? null,
          }
        })
        return {
          ...m,
          user: {
            id: user?.id ?? m.userId,
            fullName: user?.fullName ?? 'Unknown',
            email: user?.email ?? '',
            avatarUrl: user?.avatarUrl ?? null,
            status: user?.status ?? 'active',
            lastLoginAt: user?.lastLoginAt ?? null,
          },
          businesses,
        }
      })
  },

  async getOnboarding(): Promise<OnboardingState> {
    await delay()
    const ctx = requireAuthContext()
    const state = seedData.onboardings.find(
      (o) => o.userId === ctx.user.id && o.tenantId === ctx.tenant.id,
    )
    if (!state) {
      throw new AppError('Onboarding state not found', { code: 'not_found', status: 404 })
    }
    return state
  },

  async updateOnboardingStep(step: OnboardingStep): Promise<OnboardingState> {
    await delay()
    const ctx = requireAuthContext()
    const state = seedData.onboardings.find(
      (o) => o.userId === ctx.user.id && o.tenantId === ctx.tenant.id,
    )
    if (!state) {
      throw new AppError('Onboarding state not found', { code: 'not_found', status: 404 })
    }
    state.currentStep = step
    state.updatedAt = new Date().toISOString()
    return state
  },

  async completeOnboarding(input: {
    leadInterest?: string | null
  }): Promise<OnboardingState> {
    await delay()
    const ctx = requireAuthContext()
    const state = seedData.onboardings.find(
      (o) => o.userId === ctx.user.id && o.tenantId === ctx.tenant.id,
    )
    if (!state) {
      throw new AppError('Onboarding state not found', { code: 'not_found', status: 404 })
    }
    state.leadInterest = input.leadInterest ?? state.leadInterest
    state.currentStep = 'complete'
    state.completed = true
    state.completedAt = new Date().toISOString()
    state.updatedAt = state.completedAt
    return state
  },
}
