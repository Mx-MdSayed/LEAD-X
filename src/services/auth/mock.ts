import type { AuthSession, User } from '@/types'
import type {
  AuthProvider,
  LoginCredentials,
  RegisterInput,
  ResetPasswordInput,
  UpdateProfileInput,
} from './types'
import { seedData, slugify } from '@/data/seed'
import { AppError } from '@/lib/errors'
import {
  delay,
  requireAuthContext,
  resolveSessionFromToken,
  setStoredToken,
} from '@/services/session/context'
import { AUDIT_ACTIONS } from '@/types'
import { getPlanById } from '@/config/plans'

/**
 * Mock auth provider — credentials live outside user records.
 * Simulates a secure auth provider adapter.
 */
export class MockAuthProvider implements AuthProvider {
  async login(credentials: LoginCredentials): Promise<AuthSession> {
    await delay()
    const email = credentials.email.trim().toLowerCase()
    const user = seedData.users.find((u) => u.email.toLowerCase() === email)
    const expected = seedData.credentials[email]

    if (!user || !expected || credentials.password !== expected) {
      throw new AppError('Invalid email or password', {
        code: 'unauthorized',
        status: 401,
      })
    }
    if (user.status === 'suspended') {
      throw new AppError('Your account has been suspended', {
        code: 'forbidden',
        status: 403,
      })
    }
    if (user.status === 'deleted') {
      throw new AppError('Invalid email or password', {
        code: 'unauthorized',
        status: 401,
      })
    }

    user.lastLoginAt = new Date().toISOString()
    user.updatedAt = user.lastLoginAt
    const session = this.buildSession(user)
    setStoredToken(session.accessToken)
    seedData.auditLogs.unshift({
      id: `audit_${crypto.randomUUID()}`,
      userId: user.id,
      tenantId: session.tenant.id,
      businessId: null,
      action: AUDIT_ACTIONS.USER_LOGIN,
      entityType: 'user',
      entityId: user.id,
      metadata: { email: user.email },
      timestamp: new Date().toISOString(),
      ipAddress: null,
    })
    return session
  }

  async register(input: RegisterInput): Promise<AuthSession> {
    await delay()
    const email = input.email.trim().toLowerCase()
    if (seedData.users.some((u) => u.email.toLowerCase() === email)) {
      throw new AppError('An account with this email already exists', {
        code: 'validation_failed',
        status: 400,
      })
    }
    if (input.password.length < 8) {
      throw new AppError('Password must be at least 8 characters', {
        code: 'validation_failed',
        status: 400,
      })
    }
    if (!input.acceptTerms) {
      throw new AppError('You must accept the terms to continue', {
        code: 'validation_failed',
        status: 400,
      })
    }

    const now = new Date().toISOString()
    const user: User = {
      id: `user_${crypto.randomUUID()}`,
      email,
      fullName: input.fullName.trim(),
      avatarUrl: null,
      phone: input.phone?.trim() || null,
      timezone: 'Asia/Kolkata',
      isSuperAdmin: false,
      lastLoginAt: now,
      status: 'active',
      createdAt: now,
      updatedAt: now,
    }
    seedData.users.push(user)
    seedData.credentials[email] = input.password

    const tenantName = `${user.fullName}'s Workspace`
    const tenant = {
      id: `tenant_${crypto.randomUUID()}`,
      name: tenantName,
      slug: slugify(tenantName) || `workspace-${crypto.randomUUID().slice(0, 8)}`,
      ownerUserId: user.id,
      status: 'active' as const,
      createdAt: now,
      updatedAt: now,
    }
    seedData.tenants.push(tenant)

    seedData.members.push({
      id: `member_${crypto.randomUUID()}`,
      tenantId: tenant.id,
      userId: user.id,
      role: 'OWNER',
      status: 'active',
      invitedBy: null,
      invitedAt: null,
      joinedAt: now,
      createdAt: now,
      updatedAt: now,
    })

    seedData.onboardings.push({
      id: `onb_${crypto.randomUUID()}`,
      userId: user.id,
      tenantId: tenant.id,
      completed: false,
      currentStep: 'welcome',
      leadInterest: null,
      completedAt: null,
      createdAt: now,
      updatedAt: now,
    })

    seedData.subscriptions.push({
      id: `sub_${crypto.randomUUID()}`,
      tenantId: tenant.id,
      planId: 'trial',
      status: 'trialing',
      billingInterval: 'monthly',
      provider: 'mock',
      providerCustomerId: `cus_${tenant.id}`,
      providerSubscriptionId: null,
      currentPeriodStart: now,
      currentPeriodEnd: new Date(Date.now() + 1000 * 60 * 60 * 24 * 30).toISOString(),
      trialStart: now,
      trialEnd: new Date(Date.now() + 1000 * 60 * 60 * 24 * 30).toISOString(),
      cancelAtPeriodEnd: false,
      cancelledAt: null,
      externalSubscriptionId: null,
      createdAt: now,
      updatedAt: now,
    })

    const trialPlan = getPlanById('trial')
    seedData.creditAccounts.push({
      id: `credits_${crypto.randomUUID()}`,
      tenantId: tenant.id,
      balance: trialPlan.periodCreditAllocation,
      reserved: 0,
      monthlyLimit: trialPlan.monthlyCreditLimit,
      usedCredits: 0,
      remainingCredits: trialPlan.periodCreditAllocation,
      periodStart: now,
      periodEnd: new Date(Date.now() + 1000 * 60 * 60 * 24 * 30).toISOString(),
      createdAt: now,
      updatedAt: now,
    })

    const session = this.buildSession(user)
    setStoredToken(session.accessToken)
    seedData.auditLogs.unshift({
      id: `audit_${crypto.randomUUID()}`,
      userId: user.id,
      tenantId: tenant.id,
      businessId: null,
      action: AUDIT_ACTIONS.USER_REGISTERED,
      entityType: 'user',
      entityId: user.id,
      metadata: { email: user.email },
      timestamp: now,
      ipAddress: null,
    })
    return session
  }

  async logout(): Promise<void> {
    await delay(80)
    try {
      const ctx = requireAuthContext()
      seedData.auditLogs.unshift({
        id: `audit_${crypto.randomUUID()}`,
        userId: ctx.user.id,
        tenantId: ctx.tenant.id,
        businessId: null,
        action: AUDIT_ACTIONS.USER_LOGOUT,
        entityType: 'user',
        entityId: ctx.user.id,
        metadata: null,
        timestamp: new Date().toISOString(),
        ipAddress: null,
      })
    } catch {
      // already logged out
    }
    setStoredToken(null)
  }

  async getSession(): Promise<AuthSession | null> {
    await delay(40)
    const token =
      typeof localStorage !== 'undefined' ? localStorage.getItem('leadx.session.token') : null
    if (!token) {
      setStoredToken(null)
      return null
    }
    setStoredToken(token)
    return resolveSessionFromToken(token)
  }

  async getCurrentUser(): Promise<User | null> {
    const session = await this.getSession()
    return session?.user ?? null
  }

  async refreshSession(): Promise<AuthSession | null> {
    return this.getSession()
  }

  async requestPasswordReset(email: string): Promise<{ ok: true; message: string }> {
    await delay()
    const normalized = email.trim().toLowerCase()
    const user = seedData.users.find((u) => u.email.toLowerCase() === normalized)
    // Always same response — do not reveal account existence
    if (user && user.status === 'active') {
      const token = `rst_${crypto.randomUUID()}`
      seedData.passwordResetTokens[token] = {
        userId: user.id,
        expiresAt: new Date(Date.now() + 1000 * 60 * 30).toISOString(),
      }
      seedData.auditLogs.unshift({
        id: `audit_${crypto.randomUUID()}`,
        userId: user.id,
        tenantId: null,
        businessId: null,
        action: AUDIT_ACTIONS.PASSWORD_RESET_REQUESTED,
        entityType: 'user',
        entityId: user.id,
        metadata: null,
        timestamp: new Date().toISOString(),
        ipAddress: null,
      })
      // Dev-only: expose token via console for local testing — never claim email delivered
      if (import.meta.env.DEV) {
        console.info(
          '[LeadX DEV] Password reset token generated (email not sent):',
          token,
        )
      }
    }
    return {
      ok: true,
      message:
        'If an account exists for that email, reset instructions will be available when email delivery is configured. No email was sent in development mock mode.',
    }
  }

  async resetPassword(input: ResetPasswordInput): Promise<{ ok: true }> {
    await delay()
    const entry = seedData.passwordResetTokens[input.token]
    if (!entry || new Date(entry.expiresAt).getTime() < Date.now()) {
      throw new AppError('Reset link is invalid or expired', {
        code: 'validation_failed',
        status: 400,
      })
    }
    if (input.password.length < 8) {
      throw new AppError('Password must be at least 8 characters', {
        code: 'validation_failed',
        status: 400,
      })
    }
    const user = seedData.users.find((u) => u.id === entry.userId)
    if (!user) {
      throw new AppError('Reset link is invalid or expired', {
        code: 'validation_failed',
        status: 400,
      })
    }
    seedData.credentials[user.email.toLowerCase()] = input.password
    delete seedData.passwordResetTokens[input.token]
    return { ok: true }
  }

  async updateProfile(input: UpdateProfileInput): Promise<User> {
    await delay()
    const ctx = requireAuthContext()
    const user = seedData.users.find((u) => u.id === ctx.user.id)
    if (!user) {
      throw new AppError('User not found', { code: 'not_found', status: 404 })
    }
    if (input.fullName !== undefined) user.fullName = input.fullName.trim()
    if (input.phone !== undefined) user.phone = input.phone
    if (input.avatarUrl !== undefined) user.avatarUrl = input.avatarUrl
    if (input.timezone !== undefined) user.timezone = input.timezone
    user.updatedAt = new Date().toISOString()
    seedData.auditLogs.unshift({
      id: `audit_${crypto.randomUUID()}`,
      userId: user.id,
      tenantId: ctx.tenant.id,
      businessId: null,
      action: AUDIT_ACTIONS.PROFILE_UPDATED,
      entityType: 'user',
      entityId: user.id,
      metadata: { fields: Object.keys(input) },
      timestamp: user.updatedAt,
      ipAddress: null,
    })
    return user
  }

  async changePassword(input: {
    currentPassword: string
    newPassword: string
  }): Promise<{ ok: true }> {
    await delay()
    const ctx = requireAuthContext()
    const email = ctx.user.email.toLowerCase()
    if (seedData.credentials[email] !== input.currentPassword) {
      throw new AppError('Current password is incorrect', {
        code: 'validation_failed',
        status: 400,
      })
    }
    if (input.newPassword.length < 8) {
      throw new AppError('Password must be at least 8 characters', {
        code: 'validation_failed',
        status: 400,
      })
    }
    seedData.credentials[email] = input.newPassword
    return { ok: true }
  }

  private buildSession(user: User): AuthSession {
    const membership = seedData.members.find(
      (m) => m.userId === user.id && m.status === 'active',
    )
    const tenant = seedData.tenants.find((t) => t.id === membership?.tenantId)
    if (!membership || !tenant) {
      throw new AppError('No tenant membership found', { code: 'forbidden', status: 403 })
    }
    const onboarding = seedData.onboardings.find(
      (o) => o.userId === user.id && o.tenantId === tenant.id,
    )
    const token = `mock_token_${user.id}`
    return {
      user,
      tenant,
      membership,
      accessToken: token,
      expiresAt: new Date(Date.now() + 1000 * 60 * 60 * 24).toISOString(),
      onboardingCompleted: onboarding?.completed ?? false,
    }
  }
}
