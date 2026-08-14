import type { ISODateString, Timestamps, UUID } from './common'
import type { Role } from '@/config/permissions'

export type UserStatus = 'active' | 'suspended' | 'pending_verification' | 'deleted'

export interface User extends Timestamps {
  id: UUID
  email: string
  fullName: string
  avatarUrl: string | null
  phone: string | null
  timezone: string
  isSuperAdmin: boolean
  lastLoginAt: ISODateString | null
  status: UserStatus
}

export type TenantStatus = 'active' | 'suspended' | 'archived'

export interface Tenant extends Timestamps {
  id: UUID
  name: string
  slug: string
  ownerUserId: UUID
  status: TenantStatus
}

export type TenantMemberStatus = 'invited' | 'active' | 'suspended' | 'removed'

export interface TenantMember extends Timestamps {
  id: UUID
  tenantId: UUID
  userId: UUID
  role: Role
  status: TenantMemberStatus
  invitedBy: UUID | null
  invitedAt: ISODateString | null
  joinedAt: ISODateString | null
}

export type OnboardingStep = 'welcome' | 'business' | 'lead_interest' | 'complete'

export interface OnboardingState {
  id: UUID
  userId: UUID
  tenantId: UUID
  completed: boolean
  currentStep: OnboardingStep
  leadInterest: string | null
  completedAt: ISODateString | null
  createdAt: ISODateString
  updatedAt: ISODateString
}

export type InvitationStatus = 'pending' | 'accepted' | 'expired' | 'cancelled'

export interface TeamInvitation {
  id: UUID
  tenantId: UUID
  email: string
  role: Role
  /** Opaque reference — never log or display the raw secret */
  tokenRef: string
  status: InvitationStatus
  invitedBy: UUID
  expiresAt: ISODateString
  createdAt: ISODateString
  updatedAt: ISODateString
}

export interface AuthSession {
  user: User
  tenant: Tenant
  membership: TenantMember
  accessToken: string
  expiresAt: ISODateString
  onboardingCompleted: boolean
}
