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

export type TenantStatus = 'active' | 'trial' | 'suspended' | 'cancelled' | 'archived'

export interface Tenant extends Timestamps {
  id: UUID
  name: string
  slug: string
  ownerUserId: UUID
  status: TenantStatus
  /** Linked subscription plan id when known — never trust client overrides */
  planId?: string | null
  logoUrl?: string | null
  defaultTimezone?: string
}

export type TenantMemberStatus = 'invited' | 'active' | 'suspended' | 'removed'

export interface TenantMember extends Timestamps {
  id: UUID
  tenantId: UUID
  userId: UUID
  role: Role
  /** Optional role catalog id for future CUSTOM roles */
  roleId?: string | null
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
  roleId?: string | null
  /** SHA-256 hash of raw invitation token — never store raw token */
  tokenHash: string
  /** @deprecated prefer tokenHash */
  tokenRef?: string
  status: InvitationStatus
  invitedBy: UUID
  expiresAt: ISODateString
  acceptedAt?: ISODateString | null
  createdAt: ISODateString
  updatedAt: ISODateString
}

/** Workspace / tenant settings (Prompt 15) */
export interface WorkspaceSettings extends Timestamps {
  id: UUID
  tenantId: UUID
  displayName: string
  logoUrl: string | null
  defaultTimezone: string
  defaultLeadQualityThreshold: number
  defaultNotificationEnabled: boolean
  /** When true, non-OWNER/ADMIN users require business_memberships */
  enforceBusinessScope: boolean
  invitationExpiryDays: number
}

export interface AuthSession {
  user: User
  tenant: Tenant
  membership: TenantMember
  accessToken: string
  expiresAt: ISODateString
  onboardingCompleted: boolean
}
