import type { Role } from '@/config/permissions'
import type { TeamInvitation, TenantMember } from '@/types'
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

export const teamService = {
  listMembers(): Promise<TeamMemberView[]> {
    return tenantService.getMembers()
  },

  async inviteMember(input: {
    email: string
    role: Role
  }): Promise<{ invitation: TeamInvitation; message: string }> {
    await delay()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'team.invite')

    if (input.role === 'OWNER') {
      throw new AppError('Cannot invite a new OWNER via invitation', {
        code: 'validation_failed',
        status: 400,
      })
    }

    const limit = await subscriptionLimitService.canAddTeamMember(ctx.tenant.id)
    if (!limit.allowed) {
      throw new AppError(limit.reason ?? 'Team member limit reached', {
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
        code: 'validation_failed',
        status: 400,
      })
    }

    const pending = seedData.invitations.find(
      (i) =>
        i.tenantId === ctx.tenant.id &&
        i.email === email &&
        i.status === 'pending',
    )
    if (pending) {
      throw new AppError('An invitation is already pending for this email', {
        code: 'validation_failed',
        status: 400,
      })
    }

    const now = new Date().toISOString()
    const rawToken = `inv_${crypto.randomUUID()}`
    const invitation: TeamInvitation = {
      id: `invite_${crypto.randomUUID()}`,
      tenantId: ctx.tenant.id,
      email,
      role: input.role,
      tokenRef: `ref_${crypto.randomUUID()}`,
      status: 'pending',
      invitedBy: ctx.user.id,
      expiresAt: new Date(Date.now() + 1000 * 60 * 60 * 24 * 7).toISOString(),
      createdAt: now,
      updatedAt: now,
    }
    // Store hashed-like reference only in invitation; raw token kept ephemerally for DEV log
    void rawToken
    seedData.invitations.push(invitation)

    seedData.auditLogs.unshift({
      id: `audit_${crypto.randomUUID()}`,
      userId: ctx.user.id,
      tenantId: ctx.tenant.id,
      businessId: null,
      action: AUDIT_ACTIONS.TEAM_INVITED,
      entityType: 'invitation',
      entityId: invitation.id,
      metadata: { email, role: input.role },
      timestamp: now,
      ipAddress: null,
    })

    return {
      invitation,
      message:
        'Invitation created. Email delivery is not configured in development — no email was sent.',
    }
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
      throw new AppError('Cannot change the OWNER role', {
        code: 'forbidden',
        status: 403,
      })
    }
    const previous = member.role
    member.role = role
    member.updatedAt = new Date().toISOString()
    seedData.auditLogs.unshift({
      id: `audit_${crypto.randomUUID()}`,
      userId: ctx.user.id,
      tenantId: ctx.tenant.id,
      businessId: null,
      action: AUDIT_ACTIONS.TEAM_ROLE_CHANGED,
      entityType: 'tenant_member',
      entityId: member.id,
      metadata: { from: previous, to: role },
      timestamp: member.updatedAt,
      ipAddress: null,
    })
    return member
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
    if (member.role === 'OWNER' || member.userId === ctx.user.id) {
      throw new AppError('Cannot remove this member', {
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
    return seedData.invitations.filter((i) => i.tenantId === ctx.tenant.id)
  },
}
