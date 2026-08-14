import type { AuthSession, User } from '@/types'
import type { AuthProvider, LoginCredentials, RegisterInput } from './types'
import { seedData } from '@/data/seed'
import { AppError } from '@/lib/errors'

const SESSION_KEY = 'leadx.dev.session'

function delay(ms = 200): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export class MockAuthProvider implements AuthProvider {
  async login(credentials: LoginCredentials): Promise<AuthSession> {
    await delay()
    const user = seedData.users.find(
      (u) => u.email.toLowerCase() === credentials.email.toLowerCase(),
    )
    if (!user || credentials.password !== 'password') {
      throw new AppError('Invalid email or password', {
        code: 'unauthorized',
        status: 401,
      })
    }
    const session = this.buildSession(user)
    localStorage.setItem(SESSION_KEY, JSON.stringify(session))
    return session
  }

  async register(input: RegisterInput): Promise<AuthSession> {
    await delay()
    const existing = seedData.users.find(
      (u) => u.email.toLowerCase() === input.email.toLowerCase(),
    )
    if (existing) {
      throw new AppError('An account with this email already exists', {
        code: 'validation_failed',
        status: 400,
      })
    }

    const now = new Date().toISOString()
    const user: User = {
      id: `user_${crypto.randomUUID()}`,
      email: input.email,
      fullName: input.fullName,
      avatarUrl: null,
      phone: null,
      isSuperAdmin: false,
      lastLoginAt: now,
      status: 'active',
      createdAt: now,
      updatedAt: now,
    }
    seedData.users.push(user)

    const tenant = {
      id: `tenant_${crypto.randomUUID()}`,
      name: input.companyName,
      slug: input.companyName.toLowerCase().replace(/\s+/g, '-'),
      ownerUserId: user.id,
      status: 'active' as const,
      createdAt: now,
      updatedAt: now,
    }
    seedData.tenants.push(tenant)

    const membership = {
      id: `member_${crypto.randomUUID()}`,
      tenantId: tenant.id,
      userId: user.id,
      role: 'OWNER' as const,
      status: 'active' as const,
      invitedBy: null,
      createdAt: now,
      updatedAt: now,
    }
    seedData.members.push(membership)

    const session = this.buildSession(user)
    localStorage.setItem(SESSION_KEY, JSON.stringify(session))
    return session
  }

  async logout(): Promise<void> {
    await delay(100)
    localStorage.removeItem(SESSION_KEY)
  }

  async getSession(): Promise<AuthSession | null> {
    await delay(50)
    const raw = localStorage.getItem(SESSION_KEY)
    if (!raw) {
      // Auto-session for development convenience
      const demo = seedData.users[0]
      if (!demo) return null
      const session = this.buildSession(demo)
      localStorage.setItem(SESSION_KEY, JSON.stringify(session))
      return session
    }
    try {
      return JSON.parse(raw) as AuthSession
    } catch {
      localStorage.removeItem(SESSION_KEY)
      return null
    }
  }

  async getCurrentUser(): Promise<User | null> {
    const session = await this.getSession()
    return session?.user ?? null
  }

  async requestPasswordReset(email: string): Promise<{ ok: true }> {
    await delay()
    void email
    return { ok: true }
  }

  private buildSession(user: User): AuthSession {
    const membership = seedData.members.find((m) => m.userId === user.id)
    const tenant =
      seedData.tenants.find((t) => t.id === membership?.tenantId) ?? seedData.tenants[0]
    if (!membership || !tenant) {
      throw new AppError('No tenant membership found', { code: 'forbidden', status: 403 })
    }
    return {
      user,
      tenant,
      membership,
      accessToken: `mock_token_${user.id}`,
      expiresAt: new Date(Date.now() + 1000 * 60 * 60 * 24).toISOString(),
    }
  }
}
