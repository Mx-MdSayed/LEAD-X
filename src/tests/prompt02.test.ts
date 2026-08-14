/**
 * Prompt 02 service/security tests.
 * Run: npm test
 *
 * Uses an in-memory localStorage shim for Node.
 */

import { beforeEach, describe, expect, it } from 'vitest'
import { seedData } from '@/data/seed'
import { authService } from '@/services/auth/authService'
import { businessService } from '@/services/business/businessService'
import { teamService } from '@/services/team/teamService'
import { permissionService } from '@/services/permissions/permissionService'
import { subscriptionLimitService } from '@/services/limits/subscriptionLimitService'
import { setStoredToken, setUiActiveBusinessId } from '@/services/session/context'
import { ROLE_PERMISSIONS } from '@/config/permissions'
import { AppError } from '@/lib/errors'

function installLocalStorage() {
  const store = new Map<string, string>()
  // @ts-expect-error test shim
  globalThis.localStorage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value)
    },
    removeItem: (key: string) => {
      store.delete(key)
    },
    clear: () => store.clear(),
    key: () => null,
    length: 0,
  }
}

beforeEach(() => {
  installLocalStorage()
  setStoredToken(null)
  setUiActiveBusinessId(null)
})

async function loginAs(email: string, password = 'password') {
  return authService.login({ email, password })
}

describe('AUTH', () => {
  it('registers a user with tenant + owner membership + onboarding', async () => {
    const email = `new_${crypto.randomUUID()}@leadx.test`
    const session = await authService.register({
      fullName: 'New User',
      email,
      phone: '+91 90000 00000',
      password: 'password123',
      acceptTerms: true,
    })
    expect(session.user.email).toBe(email)
    expect(session.membership.role).toBe('OWNER')
    expect(session.tenant.name).toContain("New User")
    expect(session.onboardingCompleted).toBe(false)
    expect(seedData.credentials[email]).toBe('password123')
    expect(seedData.users.find((u) => u.email === email)?.timezone).toBeTruthy()
  })

  it('logs in and persists session token', async () => {
    const session = await loginAs('demo@leadx.app')
    expect(session.accessToken).toContain('mock_token_')
    expect(localStorage.getItem('leadx.session.token')).toBe(session.accessToken)
    const refreshed = await authService.getSession()
    expect(refreshed?.user.email).toBe('demo@leadx.app')
  })

  it('logs out and clears session', async () => {
    await loginAs('demo@leadx.app')
    await authService.logout()
    expect(await authService.getSession()).toBeNull()
  })

  it('rejects invalid credentials', async () => {
    await expect(
      authService.login({ email: 'demo@leadx.app', password: 'wrong' }),
    ).rejects.toBeInstanceOf(AppError)
  })
})

describe('TENANT ISOLATION', () => {
  it('does not expose another tenant business', async () => {
    await loginAs('demo@leadx.app')
    await expect(businessService.getBusiness('biz_other_secret')).rejects.toMatchObject({
      code: 'not_found',
      status: 404,
    })
  })

  it('lists only own-tenant businesses', async () => {
    await loginAs('demo@leadx.app')
    const list = await businessService.listBusinesses({ includeArchived: true })
    expect(list.every((b) => b.tenantId === 'tenant_demo')).toBe(true)
    expect(list.some((b) => b.id === 'biz_other_secret')).toBe(false)
  })

  it('blocks businessId manipulation across tenants on switch', async () => {
    await loginAs('demo@leadx.app')
    await expect(businessService.setActiveBusiness('biz_other_secret')).rejects.toMatchObject({
      code: 'not_found',
    })
  })
})

describe('BUSINESS', () => {
  it('creates, archives, and restores a business', async () => {
    await loginAs('demo@leadx.app')
    const created = await businessService.createBusiness({
      name: `Temp Biz ${crypto.randomUUID().slice(0, 6)}`,
      businessType: 'Services',
      industry: 'IT / Software',
      country: 'India',
    })
    expect(created.tenantId).toBe('tenant_demo')
    expect(created.status).toBe('active')

    const archived = await businessService.archiveBusiness(created.id)
    expect(archived.status).toBe('archived')
    expect(archived.archivedAt).toBeTruthy()

    const restored = await businessService.restoreBusiness(created.id)
    expect(restored.status).toBe('active')
  })

  it('updates business without allowing tenantId mutation', async () => {
    await loginAs('demo@leadx.app')
    const updated = await businessService.updateBusiness('biz_it', {
      description: 'Updated description',
    })
    expect(updated.tenantId).toBe('tenant_demo')
    expect(updated.description).toBe('Updated description')
  })
})

describe('ROLES & PERMISSIONS', () => {
  it('OWNER has all listed permissions', () => {
    expect(ROLE_PERMISSIONS.OWNER.includes('subscription.manage')).toBe(true)
    expect(ROLE_PERMISSIONS.OWNER.includes('business.create')).toBe(true)
  })

  it('SALES_EXECUTIVE cannot manage subscription or create businesses', () => {
    expect(ROLE_PERMISSIONS.SALES_EXECUTIVE.includes('subscription.manage')).toBe(false)
    expect(ROLE_PERMISSIONS.SALES_EXECUTIVE.includes('business.create')).toBe(false)
    expect(ROLE_PERMISSIONS.SALES_EXECUTIVE.includes('lead.update')).toBe(true)
  })

  it('MANAGER cannot archive business or manage subscription', () => {
    expect(ROLE_PERMISSIONS.MANAGER.includes('business.archive')).toBe(false)
    expect(ROLE_PERMISSIONS.MANAGER.includes('subscription.manage')).toBe(false)
    expect(ROLE_PERMISSIONS.MANAGER.includes('campaign.create')).toBe(true)
  })

  it('enforces create permission for sales role at service layer', async () => {
    await loginAs('sales@leadx.app')
    await expect(
      businessService.createBusiness({
        name: 'Should Fail',
        businessType: 'X',
        industry: 'Y',
        country: 'India',
      }),
    ).rejects.toMatchObject({ code: 'forbidden' })
  })

  it('canAccessBusiness returns false for foreign business', async () => {
    await loginAs('demo@leadx.app')
    expect(permissionService.canAccessBusiness('biz_other_secret')).toBe(false)
    expect(permissionService.canAccessBusiness('biz_real_estate')).toBe(true)
  })
})

describe('TEAM', () => {
  it('creates invitation without claiming email delivery', async () => {
    await loginAs('demo@leadx.app')
    const result = await teamService.inviteMember({
      email: `invite_${crypto.randomUUID().slice(0, 6)}@example.com`,
      role: 'MANAGER',
    })
    expect(result.invitation.status).toBe('pending')
    expect(result.message.toLowerCase()).toContain('no email was sent')
  })

  it('updates role and suspends member', async () => {
    await loginAs('demo@leadx.app')
    const members = await teamService.listMembers()
    const sales = members.find((m) => m.user.email === 'sales@leadx.app')
    expect(sales).toBeTruthy()
    if (!sales) return
    const updated = await teamService.updateMemberRole(sales.id, 'MANAGER')
    expect(updated.role).toBe('MANAGER')
    const suspended = await teamService.suspendMember(sales.id)
    expect(suspended.status).toBe('suspended')
    // restore for other tests
    sales.status = 'active'
    sales.role = 'SALES_EXECUTIVE'
  })
})

describe('SUBSCRIPTION LIMITS', () => {
  it('checks business limits for starter tenant', async () => {
    const result = await subscriptionLimitService.canCreateBusiness('tenant_other')
    // other tenant is on starter with 1 active business already
    expect(result.allowed).toBe(false)
  })

  it('allows campaign limit checks', async () => {
    // starter tenant has a numeric campaign cap; enterprise may be unlimited (null)
    const result = await subscriptionLimitService.canCreateCampaign('tenant_other')
    expect(result.limit).toBeTypeOf('number')
  })
})

describe('AUDIT', () => {
  it('records login without storing secrets', async () => {
    await loginAs('demo@leadx.app')
    const latest = seedData.auditLogs[0]
    expect(latest?.action).toBe('user.login')
    expect(JSON.stringify(latest?.metadata ?? {})).not.toMatch(/password/i)
  })
})
