/**
 * Prompt 15 — Multi-tenant workspace + team RBAC + business access.
 */

import { beforeEach, describe, expect, it } from 'vitest'
import { seedData } from '@/data/seed'
import { authService } from '@/services/auth/authService'
import { businessService } from '@/services/business/businessService'
import { campaignService } from '@/services/campaigns/campaignService'
import { leadService } from '@/services/leads/leadDiscoveryService'
import { teamService } from '@/services/team/teamService'
import { permissionService } from '@/services/permissions/permissionService'
import { leadExportService } from '@/services/leads/leadExportService'
import { platformTenantService } from '@/services/platform/platformTenantService'
import { workspaceSettingsService } from '@/services/tenant/workspaceSettingsService'
import {
  tenantAccessService,
  businessAccessService,
  campaignAccessService,
  leadAccessService,
} from '@/services/access/accessServices'
import { rateLimitService, securityEventService } from '@/services/security/securityEventService'
import { setStoredToken, setUiActiveBusinessId, requireAuthContext } from '@/services/session/context'
import { ROLE_PERMISSIONS, roleHasPermission } from '@/config/permissions'
import { sha256Hex, timingSafeEqual } from '@/lib/cryptoHash'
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
  rateLimitService.reset()
  securityEventService.reset()
})

async function loginAs(email: string, password = 'password') {
  return authService.login({ email, password })
}

describe('Prompt 15 — RBAC matrix', () => {
  it('OWNER has billing.manage; VIEWER does not export or manage billing', () => {
    expect(roleHasPermission('OWNER', 'billing.manage')).toBe(true)
    expect(roleHasPermission('VIEWER', 'lead.export')).toBe(false)
    expect(roleHasPermission('VIEWER', 'billing.manage')).toBe(false)
    expect(roleHasPermission('ADMIN', 'billing.manage')).toBe(false)
    expect(roleHasPermission('ADMIN', 'team.invite')).toBe(true)
    expect(roleHasPermission('MEMBER', 'lead.discover')).toBe(true)
    expect(ROLE_PERMISSIONS.VIEWER.includes('business.create')).toBe(false)
  })

  it('permission aliases canonicalize', () => {
    expect(roleHasPermission('OWNER', 'lead.generate')).toBe(true)
    expect(roleHasPermission('MANAGER', 'billing.view')).toBe(false)
  })
})

describe('Prompt 15 — cross-tenant isolation', () => {
  it('Tenant A cannot access Tenant B business/campaign/lead (404)', async () => {
    await loginAs('demo@leadx.app')
    const otherBiz = seedData.businesses.find((b) => b.tenantId === 'tenant_other')!
    const otherCampaign = seedData.campaigns.find((c) => c.tenantId === 'tenant_other')
    const otherLead = seedData.leads.find((l) => l.tenantId === 'tenant_other')

    await expect(businessService.getBusiness(otherBiz.id)).rejects.toMatchObject({
      code: 'not_found',
      status: 404,
    })
    expect(businessAccessService.canAccessBusiness(otherBiz.id)).toBe(false)
    expect(tenantAccessService.canAccessTenant('tenant_other')).toBe(false)

    if (otherCampaign) {
      expect(campaignAccessService.canAccessCampaign(otherCampaign.id)).toBe(false)
      await expect(campaignService.getCampaign(otherCampaign.id)).rejects.toMatchObject({
        code: 'not_found',
      })
    }
    if (otherLead) {
      expect(leadAccessService.canAccessLead(otherLead.id)).toBe(false)
      await expect(leadService.getLead(otherLead.id)).rejects.toMatchObject({
        code: 'not_found',
      })
    }
  })

  it('platform owner is separated from customer OWNER for /admin APIs', async () => {
    await loginAs('other@leadx.app')
    await expect(platformTenantService.listTenants()).rejects.toMatchObject({
      code: 'forbidden',
      status: 403,
    })
  })
})

describe('Prompt 15 — business-scoped access', () => {
  it('MEMBER with cosmetics membership cannot access real-estate when scope enforced', async () => {
    await loginAs('demo@leadx.app')
    const ws = await workspaceSettingsService.get()
    await workspaceSettingsService.update({ enforceBusinessScope: true })

    await loginAs('sales@leadx.app')
    expect(permissionService.canAccessBusiness('biz_cosmetics')).toBe(true)
    expect(permissionService.canAccessBusiness('biz_real_estate')).toBe(false)

    // restore
    setStoredToken(null)
    await loginAs('demo@leadx.app')
    await workspaceSettingsService.update({
      enforceBusinessScope: ws.enforceBusinessScope,
    })
  })
})

describe('Prompt 15 — invitations', () => {
  it('stores hash only and accepts with raw token', async () => {
    await loginAs('demo@leadx.app')
    const email = `invitee_${Date.now()}@example.com`
    const { invitation, acceptToken } = await teamService.inviteMember({
      email,
      role: 'MEMBER',
      businessIds: ['biz_real_estate'],
    })
    expect(invitation.tokenHash).toBeTruthy()
    expect(invitation.tokenHash).not.toContain(acceptToken)
    expect(timingSafeEqual(invitation.tokenHash, await sha256Hex(acceptToken))).toBe(true)

    // register invitee
    seedData.credentials[email] = 'password'
    const userId = `user_${crypto.randomUUID()}`
    seedData.users.push({
      id: userId,
      email,
      fullName: 'Invitee',
      avatarUrl: null,
      phone: null,
      timezone: 'Asia/Kolkata',
      isSuperAdmin: false,
      lastLoginAt: new Date().toISOString(),
      status: 'active',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    })
    seedData.onboardings.push({
      id: `onb_${userId}`,
      userId,
      tenantId: 'tenant_demo',
      completed: true,
      currentStep: 'complete',
      leadInterest: null,
      completedAt: new Date().toISOString(),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    })
    setStoredToken(`mock_token_${userId}`)
    // accept requires membership resolution — temporarily use token without membership
    // create session by attaching after accept via direct call with auth context workaround:
    // login won't work without membership; acceptInvitation uses requireAuthContext
    // Seed a temporary membership on other tenant then accept into demo? Simpler: set runtime by adding placeholder membership removed after.
    seedData.members.push({
      id: `member_tmp_${userId}`,
      tenantId: 'tenant_other',
      userId,
      role: 'VIEWER',
      status: 'active',
      invitedBy: null,
      invitedAt: null,
      joinedAt: new Date().toISOString(),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    })
    setStoredToken(`mock_token_${userId}`)
    const member = await teamService.acceptInvitation(acceptToken)
    expect(member.tenantId).toBe('tenant_demo')
    expect(member.role).toBe('MEMBER')
    expect(member.status).toBe('active')
  })

  it('rejects expired invitations', async () => {
    await loginAs('demo@leadx.app')
    const email = `expired_${Date.now()}@example.com`
    const { invitation, acceptToken } = await teamService.inviteMember({
      email,
      role: 'VIEWER',
    })
    invitation.expiresAt = new Date(Date.now() - 1000).toISOString()

    seedData.credentials[email] = 'password'
    const userId = `user_${crypto.randomUUID()}`
    seedData.users.push({
      id: userId,
      email,
      fullName: 'Expired',
      avatarUrl: null,
      phone: null,
      timezone: 'Asia/Kolkata',
      isSuperAdmin: false,
      lastLoginAt: null,
      status: 'active',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    })
    seedData.members.push({
      id: `member_tmp2_${userId}`,
      tenantId: 'tenant_other',
      userId,
      role: 'VIEWER',
      status: 'active',
      invitedBy: null,
      invitedAt: null,
      joinedAt: new Date().toISOString(),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    })
    setStoredToken(`mock_token_${userId}`)
    await expect(teamService.acceptInvitation(acceptToken)).rejects.toThrow(/expired/i)
  })

  it('blocks duplicate pending invitations', async () => {
    await loginAs('demo@leadx.app')
    const email = `dup_${Date.now()}@example.com`
    await teamService.inviteMember({ email, role: 'MEMBER' })
    await expect(teamService.inviteMember({ email, role: 'MEMBER' })).rejects.toMatchObject({
      code: 'conflict',
      status: 409,
    })
  })
})

describe('Prompt 15 — last OWNER protection', () => {
  it('cannot remove or downgrade the last OWNER', async () => {
    await loginAs('demo@leadx.app')
    const owner = seedData.members.find(
      (m) => m.tenantId === 'tenant_demo' && m.role === 'OWNER' && m.status === 'active',
    )!
    await expect(teamService.removeMember(owner.id)).rejects.toMatchObject({
      status: 403,
    })
    // create second owner temporarily to allow test of remove path blocked for self
    await expect(teamService.updateMemberRole(owner.id, 'ADMIN')).rejects.toMatchObject({
      status: 403,
    })
  })
})

describe('Prompt 15 — suspended tenant + export + bulk', () => {
  it('platform owner can suspend tenant and block discovery', async () => {
    await loginAs('demo@leadx.app')
    const campaign = seedData.campaigns.find((c) => c.tenantId === 'tenant_demo')!

    await loginAs('demo@leadx.app') // super admin demo
    await platformTenantService.suspendTenant('tenant_other')
    const other = seedData.tenants.find((t) => t.id === 'tenant_other')!
    expect(other.status).toBe('suspended')

    // Suspend demo and ensure operational gate
    await platformTenantService.suspendTenant('tenant_demo')
    await expect(
      import('@/services/leads/leadDiscoveryService').then((m) =>
        m.leadDiscoveryJobService.createJob({ campaignId: campaign.id, preview: true }),
      ),
    ).rejects.toMatchObject({ status: 403 })

    await platformTenantService.reactivateTenant('tenant_demo')
    await platformTenantService.reactivateTenant('tenant_other')
  })

  it('VIEWER cannot export; OWNER export authorizes every lead id', async () => {
    await loginAs('viewer@leadx.app')
    const lead = seedData.leads.find((l) => l.tenantId === 'tenant_demo')!
    await expect(leadExportService.exportLeads([lead.id])).rejects.toMatchObject({
      status: 403,
    })

    await loginAs('demo@leadx.app')
    const foreign = seedData.leads.find((l) => l.tenantId === 'tenant_other')
    if (foreign) {
      await expect(
        leadExportService.exportLeads([lead.id, foreign.id]),
      ).rejects.toMatchObject({ code: 'not_found' })
    }
    const result = await leadExportService.exportLeads([lead.id])
    expect(result.exported).toBe(1)
    expect(result.csv).toContain(lead.id)
  })

  it('bulk auth rejects mixed authorized/unauthorized resources', async () => {
    await loginAs('demo@leadx.app')
    const a = seedData.leads.find((l) => l.tenantId === 'tenant_demo')!
    const b = seedData.leads.find((l) => l.tenantId === 'tenant_other')
    const authz = permissionService.authorizeBulkLeadIds(
      b ? [a.id, b.id] : [a.id, 'lead_missing_xyz'],
    )
    expect(authz.denied.length).toBeGreaterThan(0)
    expect(authz.allowed).toContain(a.id)
  })
})

describe('Prompt 15 — business limit message', () => {
  it('uses exact business limit copy', async () => {
    await loginAs('other@leadx.app')
    try {
      await businessService.createBusiness({
        name: 'Extra',
        businessType: 'AGENCY',
        industry: 'Marketing',
        country: 'India',
      })
      expect.unreachable('should throw')
    } catch (e) {
      expect(e).toBeInstanceOf(AppError)
      expect((e as AppError).message).toMatch(/Your current plan has reached its business limit/i)
    }
  })
})

describe('Prompt 15 — rate limit + security events', () => {
  it('records rate limit events when exceeded', () => {
    const key = `test_${Date.now()}`
    for (let i = 0; i < 20; i += 1) {
      rateLimitService.check('invitation', key)
    }
    expect(() => rateLimitService.require('invitation', key)).toThrow(/Too many requests/i)
    expect(securityEventService.listForOwner().some((e) => e.kind === 'RATE_LIMIT')).toBe(true)
  })
})

describe('Prompt 15 — session derives tenant (never trust body)', () => {
  it('requireAuthContext tenant comes from membership', async () => {
    await loginAs('manager@leadx.app')
    const ctx = requireAuthContext()
    expect(ctx.tenant.id).toBe('tenant_demo')
    expect(ctx.role).toBe('MANAGER')
  })
})
