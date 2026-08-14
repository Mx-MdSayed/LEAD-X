import type { ISODateString, Timestamps, UUID } from './common'
import type { Role } from '@/config/permissions'

export interface User extends Timestamps {
  id: UUID
  email: string
  fullName: string
  avatarUrl: string | null
  phone: string | null
  isSuperAdmin: boolean
  lastLoginAt: ISODateString | null
  status: 'active' | 'invited' | 'disabled'
}

export interface Tenant extends Timestamps {
  id: UUID
  name: string
  slug: string
  ownerUserId: UUID
  status: 'active' | 'suspended' | 'archived'
}

export interface TenantMember extends Timestamps {
  id: UUID
  tenantId: UUID
  userId: UUID
  role: Role
  status: 'active' | 'invited' | 'removed'
  invitedBy: UUID | null
}

export interface AuthSession {
  user: User
  tenant: Tenant
  membership: TenantMember
  accessToken: string
  expiresAt: ISODateString
}
