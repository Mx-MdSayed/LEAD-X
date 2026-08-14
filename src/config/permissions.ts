/**
 * Role & permission architecture (Prompt 02 + Prompt 15).
 * Authorization must be enforced in services (server-side equivalent).
 * UI helpers are for gating only — never trust them alone.
 *
 * Roles: OWNER | ADMIN | MANAGER | MEMBER | VIEWER
 * Legacy: SALES_EXECUTIVE → same grants as MEMBER
 */

export const ROLES = {
  OWNER: 'OWNER',
  ADMIN: 'ADMIN',
  MANAGER: 'MANAGER',
  MEMBER: 'MEMBER',
  VIEWER: 'VIEWER',
  /** @deprecated use MEMBER */
  SALES_EXECUTIVE: 'SALES_EXECUTIVE',
} as const

export type Role = (typeof ROLES)[keyof typeof ROLES]

export const ROLE_DESCRIPTIONS: Record<Role, string> = {
  OWNER: 'Full tenant, business, billing, and team control.',
  ADMIN: 'Operational administration across businesses and team (not billing manage).',
  MANAGER: 'Business/campaign/lead management.',
  MEMBER: 'Lead and campaign operations within assigned scope.',
  VIEWER: 'Read-only access.',
  SALES_EXECUTIVE: 'Legacy alias of MEMBER — assigned lead management.',
}

export const PERMISSIONS = {
  'tenant.view': 'tenant.view',
  'tenant.update': 'tenant.update',
  'business.view': 'business.view',
  'business.create': 'business.create',
  'business.update': 'business.update',
  'business.delete': 'business.delete',
  'business.archive': 'business.archive',
  'business.restore': 'business.restore',
  'campaign.view': 'campaign.view',
  'campaign.create': 'campaign.create',
  'campaign.update': 'campaign.update',
  'campaign.delete': 'campaign.delete',
  'campaign.archive': 'campaign.archive',
  'campaign.activate': 'campaign.activate',
  'campaign.pause': 'campaign.pause',
  'campaign.resume': 'campaign.resume',
  'campaign.duplicate': 'campaign.duplicate',
  'lead.view': 'lead.view',
  'lead.create': 'lead.create',
  'lead.update': 'lead.update',
  'lead.delete': 'lead.delete',
  'lead.export': 'lead.export',
  'lead.generate': 'lead.generate',
  'lead.discover': 'lead.discover',
  'lead.verify': 'lead.verify',
  'lead.qualify': 'lead.qualify',
  'automation.view': 'automation.view',
  'automation.manage': 'automation.manage',
  'analytics.view': 'analytics.view',
  'team.view': 'team.view',
  'team.invite': 'team.invite',
  'team.manage': 'team.manage',
  'team.update': 'team.update',
  'team.remove': 'team.remove',
  'billing.view': 'billing.view',
  'billing.manage': 'billing.manage',
  'subscription.view': 'subscription.view',
  'subscription.manage': 'subscription.manage',
  'settings.view': 'settings.view',
  'settings.update': 'settings.update',
} as const

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS]

/** Normalize aliases so callers can use billing.* or lead.generate interchangeably */
export function canonicalizePermission(permission: Permission): Permission {
  switch (permission) {
    case 'billing.view':
      return 'subscription.view'
    case 'billing.manage':
      return 'subscription.manage'
    case 'lead.generate':
      return 'lead.discover'
    case 'team.manage':
      return 'team.update'
    case 'business.delete':
      return 'business.archive'
    case 'campaign.delete':
      return 'campaign.archive'
    default:
      return permission
  }
}

const ALL_PERMISSIONS = Object.values(PERMISSIONS)

const OWNER_PERMS = ALL_PERMISSIONS

const ADMIN_PERMS: Permission[] = ALL_PERMISSIONS.filter(
  (p) => p !== 'billing.manage' && p !== 'subscription.manage',
)

const MANAGER_PERMS: Permission[] = [
  'tenant.view',
  'business.view',
  'business.create',
  'business.update',
  'campaign.view',
  'campaign.create',
  'campaign.update',
  'campaign.archive',
  'campaign.delete',
  'campaign.activate',
  'campaign.pause',
  'campaign.resume',
  'campaign.duplicate',
  'lead.view',
  'lead.create',
  'lead.update',
  'lead.delete',
  'lead.export',
  'lead.generate',
  'lead.discover',
  'lead.verify',
  'lead.qualify',
  'automation.view',
  'automation.manage',
  'analytics.view',
  'team.view',
  'settings.view',
]

const MEMBER_PERMS: Permission[] = [
  'tenant.view',
  'business.view',
  'campaign.view',
  'campaign.create',
  'campaign.update',
  'lead.view',
  'lead.create',
  'lead.update',
  'lead.generate',
  'lead.discover',
  'lead.verify',
  'lead.qualify',
  'automation.view',
  'analytics.view',
  'settings.view',
]

const VIEWER_PERMS: Permission[] = [
  'tenant.view',
  'business.view',
  'campaign.view',
  'lead.view',
  'automation.view',
  'analytics.view',
  'settings.view',
]

export const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  OWNER: OWNER_PERMS,
  ADMIN: ADMIN_PERMS,
  MANAGER: MANAGER_PERMS,
  MEMBER: MEMBER_PERMS,
  VIEWER: VIEWER_PERMS,
  SALES_EXECUTIVE: MEMBER_PERMS,
}

export function roleHasPermission(role: Role, permission: Permission): boolean {
  const canonical = canonicalizePermission(permission)
  const perms = ROLE_PERMISSIONS[role] ?? []
  return (
    perms.includes(permission) ||
    perms.includes(canonical) ||
    // Grant if role has either alias form
    (canonical !== permission && perms.includes(canonical))
  )
}

export function hasRole(current: Role | null | undefined, role: Role): boolean {
  return current === role
}

export function normalizeRole(role: Role | string): Role {
  if (role === 'SALES_EXECUTIVE') return 'MEMBER'
  if (role in ROLES) return role as Role
  return 'VIEWER'
}
