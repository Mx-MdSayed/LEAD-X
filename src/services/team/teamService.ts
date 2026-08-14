import type { Role } from '@/config/permissions'
import type { BusinessAccessLevel, TeamInvitation, TenantMember } from '@/types'
import { seedData } from '@/data/seed'
import { AppError } from '@/lib/errors'
import {
  delay,
  requireAuthContext,
  requirePermission,
} from '@/services/session/context'
import { AUDIT_ACTIONS } from '@/types'
import { subscriptionLimitService } from '@/services/limits/subscriptionLimitService'
import type { TeamMemberView } from '@/services/tenant/tenantService'
import { tenantService } from '@/services/tenant/tenantService'
import { sha256Hex, timingSafeEqual } from '@/lib/cryptoHash'
import { getWorkspaceSettingsSync } from '@/services/tenant/workspaceSettingsService'
import { rateLimitService } from '@/services/security/securityEventService'
import { securityEventService } from '@/services/security/securityEventService'
import { notificationService } from '@/services/notifications/notificationService'

function countActiveOwners(tenantId: string): number {
  return seedData.members.filter(
    (m) => m.tenantId === tenantId && m.role === 'OWNER' && m.status === 'active',
  ).length
}

function expirePendingIfNeeded(inv: TeamInvitation): TeamInvitation {
  if (inv.status === 'pending' && new Date(inv.expiresAt).getTime() < Date.now()) {
    inv.status = 'expired'
    inv.updatedAt = new Date().toISOString()
  }
  return inv
}

export const teamService = {
  listMembers(): Promise<TeamMemberView[]> {
    return tenantService.getMembers()
  },

  async inviteMember(input: {
    email: string
    role: Role
    businessIds?: string[]
  }): Promise<{ invitation: TeamInvitation; acceptToken: string; message: string }> {
    await delay()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'team.invite')
    rateLimitService.require('invitation', ctx.tenant.id)

    if (input.role === 'OWNER') {
      throw new AppError('Cannot invite a new OWNER via invitation', {
        code: 'validation_failed',
        status: 400,
      })
    }

    const limit = await subscriptionLimitService.canAddTeamMember(ctx.tenant.id)
    if (!limit.allowed) {
      throw new AppError(limit.reason ?? 'Your current plan has reached its team member limit.', {
        code: 'validation_failed',
        status: 400,
      })
    }

    const email = input.email.trim().toLowerCase()
    const existingMember = seedData.members.find((m) => {
      if (m.tenantId !== ctx.tenant.id || m.status === 'removed') return false
      const user = seedData.users.find((u) => u.id === m.userId)
      return user?.email.toLowerCase() === email
    })
    if (existingMember) {
      throw new AppError('This user is already a member of the workspace', {
        code: 'conflict',
        status: 409,
      })
    }

    const pending = seedData.invitations.find(
      (i) =>
        i.tenantId === ctx.tenant.id &&
        i.email === email &&
        i.status === 'pending',
    )
    if (pending) {
      expirePendingIfNeeded(pending)
      if (pending.status === 'pending') {
        throw new AppError('An invitation is already pending for this email', {
          code: 'conflict',
          status: 409,
        })
      }
    }

    const settings = getWorkspaceSettingsSync(ctx.tenant.id)
    const now = new Date().toISOString()
    const rawToken = `inv_${crypto.randomUUID()}_${crypto.randomUUID()}`
    const tokenHash = await sha256Hex(rawToken)
    const invitation: TeamInvitation = {
      id: `invite_${crypto.randomUUID()}`,
      tenantId: ctx.tenant.id,
      email,
      role: input.role === 'SALES_EXECUTIVE' ? 'MEMBER' : input.role,
      tokenHash,
      status: 'pending',
      invitedBy: ctx.user.id,
      expiresAt: new Date(
        Date.now() + settings.invitationExpiryDays * 86400000,
      ).toISOString(),
      acceptedAt: null,
      createdAt: now,
      updatedAt: now,
    }
    seedData.invitations.push(invitation)

    // Optional pre-assign businesses (applied on accept)
    if (input.businessIds?.length) {
      if (!seedData.pendingInviteBusinesses) seedData.pendingInviteBusinesses = []
      for (const businessId of input.businessIds) {
        const biz = seedData.businesses.find(
          (b) => b.id === businessId && b.tenantId === ctx.tenant.id,
        )
        if (biz) {
          seedData.pendingInviteBusinesses.push({
            invitationId: invitation.id,
            businessId,
            accessLevel: 'EDIT' as BusinessAccessLevel,
          })
        }
      }
    }

    seedData.auditLogs.unshift({
      id: `audit_${crypto.randomUUID()}`,
      userId: ctx.user.id,
      tenantId: ctx.tenant.id,
      businessId: null,
      action: AUDIT_ACTIONS.TEAM_INVITED,
      entityType: 'invitation',
      entityId: invitation.id,
      metadata: { email, role: invitation.role },
      timestamp: now,
      ipAddress: null,
    })

    // Email foundation — no secrets beyond accept link token (dev returns token once)
    await notificationService.create({
      tenantId: ctx.tenant.id,
      userId: ctx.user.id,
      type: 'system',
      title: 'Team invitation created',
      body: `Invitation sent to ${email} for role ${invitation.role}. Expires ${new Date(invitation.expiresAt).toLocaleDateString()}.`,
      href: '/app/team',
      metadata: {
        emailSubject: `Join ${ctx.tenant.name} on LeadX`,
        role: invitation.role,
        expiresAt: invitation.expiresAt,
      },
      channel: 'email',
    })

    return {
      invitation,
      acceptToken: rawToken,
      message:
        'Invitation created. No email was sent in development; in production the accept link is emailed. Raw token is returned only in development.',
    }
  },

  async resendInvitation(invitationId: string): Promise<{ acceptToken: string; invitation: TeamInvitation }> {
    await delay(15)
    const ctx = requireAuthContext()
    requirePermission(ctx, 'team.invite')
    rateLimitService.require('invitation', ctx.tenant.id)
    const inv = seedData.invitations.find(
      (i) => i.id === invitationId && i.tenantId === ctx.tenant.id,
    )
    if (!inv) {
      throw new AppError('Invitation not found', { code: 'not_found', status: 404 })
    }
    // Invalidate previous token by rotating hash
    const settings = getWorkspaceSettingsSync(ctx.tenant.id)
    const rawToken = `inv_${crypto.randomUUID()}_${crypto.randomUUID()}`
    inv.tokenHash = await sha256Hex(rawToken)
    inv.status = 'pending'
    inv.expiresAt = new Date(
      Date.now() + settings.invitationExpiryDays * 86400000,
    ).toISOString()
    inv.updatedAt = new Date().toISOString()
    return { acceptToken: rawToken, invitation: inv }
  },

  async acceptInvitation(rawToken: string): Promise<TenantMember> {
    await delay(20)
    const ctx = requireAuthContext()
    rateLimitService.require('invitation', ctx.user.id)
    const hash = await sha256Hex(rawToken)
    const inv = seedData.invitations.find((i) => timingSafeEqual(i.tokenHash ?? '', hash))
    if (!inv) {
      securityEventService.record({
        userId: ctx.user.id,
        kind: 'INVALID_INVITATION',
        message: 'Invalid invitation token',
      })
      throw new AppError('Invitation not found', { code: 'not_found', status: 404 })
    }
    expirePendingIfNeeded(inv)
    if (inv.status === 'expired') {
      throw new AppError('This invitation has expired', {
        code: 'validation_failed',
        status: 400,
      })
    }
    if (inv.status !== 'pending') {
      throw new AppError('Invitation is no longer valid', {
        code: 'validation_failed',
        status: 400,
      })
    }
    if (ctx.user.email.toLowerCase() !== inv.email.toLowerCase()) {
      throw new AppError('Invitation email does not match your account', {
        code: 'forbidden',
        status: 403,
      })
    }

    const existing = seedData.members.find(
      (m) => m.tenantId === inv.tenantId && m.userId === ctx.user.id && m.status !== 'removed',
    )
    if (existing) {
      inv.status = 'accepted'
      inv.acceptedAt = new Date().toISOString()
      return existing
    }

    const now = new Date().toISOString()
    const member: TenantMember = {
      id: `member_${crypto.randomUUID()}`,
      tenantId: inv.tenantId,
      userId: ctx.user.id,
      role: inv.role,
      status: 'active',
      invitedBy: inv.invitedBy,
      invitedAt: inv.createdAt,
      joinedAt: now,
      createdAt: now,
      updatedAt: now,
    }
    seedData.members.push(member)
    inv.status = 'accepted'
    inv.acceptedAt = now
    inv.updatedAt = now

    const pendingBiz = (seedData.pendingInviteBusinesses ?? []).filter(
      (p) => p.invitationId === inv.id,
    )
    if (!seedData.businessMembers) seedData.businessMembers = []
    for (const p of pendingBiz) {
      seedData.businessMembers.push({
        id: `bm_${crypto.randomUUID()}`,
        tenantId: inv.tenantId,
        businessId: p.businessId,
        userId: ctx.user.id,
        role: 'SALES_USER',
        accessLevel: p.accessLevel,
        status: 'active',
        createdAt: now,
        updatedAt: now,
      })
    }

    return member
  },

  async updateMemberRole(memberId: string, role: Role): Promise<TenantMember> {
    await delay()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'team.update')
    if (role === 'OWNER') {
      throw new AppError('Cannot assign OWNER role this way', {
        code: 'validation_failed',
        status: 400,
      })
    }
    const member = seedData.members.find(
      (m) => m.id === memberId && m.tenantId === ctx.tenant.id,
    )
    if (!member || member.status === 'removed') {
      throw new AppError('Member not found', { code: 'not_found', status: 404 })
    }
    if (member.role === 'OWNER') {
      if (countActiveOwners(ctx.tenant.id) <= 1) {
        throw new AppError('Cannot downgrade the last OWNER', {
          code: 'forbidden',
          status: 403,
        })
      }
      if (ctx.role !== 'OWNER') {
        throw new AppError('Only an OWNER can change another OWNER', {
          code: 'forbidden',
          status: 403,
        })
      }
    }
    const previous = member.role
    member.role = role === 'SALES_EXECUTIVE' ? 'MEMBER' : role
    member.updatedAt = new Date().toISOString()
    seedData.auditLogs.unshift({
      id: `audit_${crypto.randomUUID()}`,
      userId: ctx.user.id,
      tenantId: ctx.tenant.id,
      businessId: null,
      action: AUDIT_ACTIONS.TEAM_ROLE_CHANGED,
      entityType: 'tenant_member',
      entityId: member.id,
      metadata: { from: previous, to: member.role },
      timestamp: member.updatedAt,
      ipAddress: null,
    })
    return member
  },

  async assignBusiness(input: {
    userId: string
    businessId: string
    accessLevel?: BusinessAccessLevel
  }): Promise<void> {
    await delay(15)
    const ctx = requireAuthContext()
    requirePermission(ctx, 'team.update')
    const business = seedData.businesses.find(
      (b) => b.id === input.businessId && b.tenantId === ctx.tenant.id,
    )
    if (!business) {
      throw new AppError('Business not found', { code: 'not_found', status: 404 })
    }
    const member = seedData.members.find(
      (m) =>
        m.tenantId === ctx.tenant.id &&
        m.userId === input.userId &&
        m.status === 'active',
    )
    if (!member) {
      throw new AppError('Member not found', { code: 'not_found', status: 404 })
    }
    if (!seedData.businessMembers) seedData.businessMembers = []
    const existing = seedData.businessMembers.find(
      (m) =>
        m.businessId === input.businessId &&
        m.userId === input.userId &&
        m.status === 'active',
    )
    const now = new Date().toISOString()
    if (existing) {
      existing.accessLevel = input.accessLevel ?? existing.accessLevel ?? 'EDIT'
      existing.updatedAt = now
      return
    }
    seedData.businessMembers.push({
      id: `bm_${crypto.randomUUID()}`,
      tenantId: ctx.tenant.id,
      businessId: input.businessId,
      userId: input.userId,
      role: 'SALES_USER',
      accessLevel: input.accessLevel ?? 'EDIT',
      status: 'active',
      createdAt: now,
      updatedAt: now,
    })
  },

  async suspendMember(memberId: string): Promise<TenantMember> {
    await delay()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'team.update')
    const member = seedData.members.find(
      (m) => m.id === memberId && m.tenantId === ctx.tenant.id,
    )
    if (!member || member.status === 'removed') {
      throw new AppError('Member not found', { code: 'not_found', status: 404 })
    }
    if (member.role === 'OWNER' || member.userId === ctx.user.id) {
      throw new AppError('Cannot suspend this member', {
        code: 'forbidden',
        status: 403,
      })
    }
    member.status = 'suspended'
    member.updatedAt = new Date().toISOString()
    seedData.auditLogs.unshift({
      id: `audit_${crypto.randomUUID()}`,
      userId: ctx.user.id,
      tenantId: ctx.tenant.id,
      businessId: null,
      action: AUDIT_ACTIONS.TEAM_MEMBER_SUSPENDED,
      entityType: 'tenant_member',
      entityId: member.id,
      metadata: null,
      timestamp: member.updatedAt,
      ipAddress: null,
    })
    return member
  },

  async removeMember(memberId: string): Promise<TenantMember> {
    await delay()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'team.remove')
    const member = seedData.members.find(
      (m) => m.id === memberId && m.tenantId === ctx.tenant.id,
    )
    if (!member || member.status === 'removed') {
      throw new AppError('Member not found', { code: 'not_found', status: 404 })
    }
    if (member.role === 'OWNER') {
      if (countActiveOwners(ctx.tenant.id) <= 1) {
        throw new AppError('Cannot remove the last OWNER', {
          code: 'forbidden',
          status: 403,
        })
      }
    }
    if (member.userId === ctx.user.id) {
      throw new AppError('Cannot remove yourself', {
        code: 'forbidden',
        status: 403,
      })
    }
    member.status = 'removed'
    member.updatedAt = new Date().toISOString()
    seedData.auditLogs.unshift({
      id: `audit_${crypto.randomUUID()}`,
      userId: ctx.user.id,
      tenantId: ctx.tenant.id,
      businessId: null,
      action: AUDIT_ACTIONS.TEAM_MEMBER_REMOVED,
      entityType: 'tenant_member',
      entityId: member.id,
      metadata: null,
      timestamp: member.updatedAt,
      ipAddress: null,
    })
    return member
  },

  async listInvitations(): Promise<TeamInvitation[]> {
    await delay()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'team.view')
    return seedData.invitations
      .filter((i) => i.tenantId === ctx.tenant.id)
      .map(expirePendingIfNeeded)
  },
}
