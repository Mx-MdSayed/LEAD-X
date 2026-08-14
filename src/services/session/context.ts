import type { AuthSession, Tenant, TenantMember, User } from '@/types'
import { seedData } from '@/data/seed'
import { AppError } from '@/lib/errors'
import type { Permission, Role } from '@/config/permissions'
import { roleHasPermission } from '@/config/permissions'

const SESSION_KEY = 'leadx.session.token'
const ACTIVE_BUSINESS_UI_KEY = 'leadx.ui.activeBusiness'

/**
 * Runtime request context — simulates server-side auth resolution from token.
 * Frontend UI preference (active business) is separate and never authoritative.
 */
let runtimeToken: string | null = null

export function getStoredToken(): string | null {
  if (runtimeToken) return runtimeToken
  if (typeof localStorage === 'undefined') return null
  return localStorage.getItem(SESSION_KEY)
}

export function setStoredToken(token: string | null): void {
  runtimeToken = token
  if (typeof localStorage === 'undefined') return
  if (token) localStorage.setItem(SESSION_KEY, token)
  else localStorage.removeItem(SESSION_KEY)
}

export function getUiActiveBusinessId(): string | null {
  if (typeof localStorage === 'undefined') return null
  return localStorage.getItem(ACTIVE_BUSINESS_UI_KEY)
}

export function setUiActiveBusinessId(id: string | null): void {
  if (typeof localStorage === 'undefined') return
  if (id) localStorage.setItem(ACTIVE_BUSINESS_UI_KEY, id)
  else localStorage.removeItem(ACTIVE_BUSINESS_UI_KEY)
}

export interface RequestContext {
  user: User
  tenant: Tenant
  membership: TenantMember
  accessToken: string
  role: Role
}

export function resolveSessionFromToken(token: string): AuthSession | null {
  if (!token.startsWith('mock_token_')) return null
  const userId = token.replace('mock_token_', '')
  const user = seedData.users.find((u) => u.id === userId)
  if (!user || user.status === 'deleted' || user.status === 'suspended') return null

  const membership = seedData.members.find(
    (m) => m.userId === user.id && m.status === 'active',
  )
  if (!membership) return null

  const tenant = seedData.tenants.find((t) => t.id === membership.tenantId)
  // CANCELLED/ARCHIVED block session. SUSPENDED allows limited billing/support session.
  if (!tenant || tenant.status === 'cancelled' || tenant.status === 'archived') {
    return null
  }

  const onboarding = seedData.onboardings.find(
    (o) => o.userId === user.id && o.tenantId === tenant.id,
  )

  return {
    user,
    tenant,
    membership,
    accessToken: token,
    expiresAt: new Date(Date.now() + 1000 * 60 * 60 * 24).toISOString(),
    onboardingCompleted: onboarding?.completed ?? false,
  }
}

export function requireAuthContext(token?: string | null): RequestContext {
  const accessToken = token ?? getStoredToken()
  if (!accessToken) {
    throw new AppError('Authentication required', { code: 'unauthorized', status: 401 })
  }
  const session = resolveSessionFromToken(accessToken)
  if (!session) {
    throw new AppError('Session expired or invalid', { code: 'unauthorized', status: 401 })
  }
  if (session.user.status === 'pending_verification') {
    throw new AppError('Account pending verification', {
      code: 'forbidden',
      status: 403,
    })
  }
  return {
    user: session.user,
    tenant: session.tenant,
    membership: session.membership,
    accessToken: session.accessToken,
    role: session.membership.role,
  }
}

export function requirePermission(ctx: RequestContext, permission: Permission): void {
  if (!roleHasPermission(ctx.role, permission)) {
    throw new AppError('You do not have permission to perform this action', {
      code: 'forbidden',
      status: 403,
    })
  }
}

/**
 * Tenant/business isolation: never leak existence of foreign records.
 */
export function requireTenantBusiness(
  ctx: RequestContext,
  businessId: string,
  options?: { allowArchived?: boolean; allowPaused?: boolean },
) {
  const business = seedData.businesses.find((b) => b.id === businessId)
  if (!business || business.tenantId !== ctx.tenant.id || business.deletedAt) {
    throw new AppError('Business not found', { code: 'not_found', status: 404 })
  }
  if (!options?.allowArchived && business.status === 'archived') {
    throw new AppError('Business is archived', { code: 'business_archived', status: 400 })
  }
  if (ctx.role !== 'OWNER' && ctx.role !== 'ADMIN' && !ctx.user.isSuperAdmin) {
    const memberships = (seedData.businessMembers ?? []).filter(
      (m) =>
        m.tenantId === ctx.tenant.id &&
        m.userId === ctx.user.id &&
        m.status === 'active',
    )
    const settings = seedData.workspaceSettings?.find((s) => s.tenantId === ctx.tenant.id)
    const enforce = settings?.enforceBusinessScope === true
    if (memberships.length > 0 && !memberships.some((m) => m.businessId === businessId)) {
      throw new AppError('Business not found', { code: 'not_found', status: 404 })
    }
    if (memberships.length === 0 && enforce) {
      throw new AppError('Business not found', { code: 'not_found', status: 404 })
    }
  }
  return business
}

export function requireActiveTenantOperational(ctx: RequestContext): void {
  if (ctx.tenant.status === 'suspended' || ctx.tenant.status === 'cancelled') {
    throw new AppError('Workspace is suspended. Limited billing access only.', {
      code: 'forbidden',
      status: 403,
    })
  }
}

export function delay(ms = 180): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}
