/**
 * Role & permission architecture.
 * Authorization must be enforced in services (server-side equivalent).
 * UI helpers are for gating only — never trust them alone.
 */

export const ROLES = {
  OWNER: 'OWNER',
  ADMIN: 'ADMIN',
  MANAGER: 'MANAGER',
  SALES_EXECUTIVE: 'SALES_EXECUTIVE',
} as const

export type Role = (typeof ROLES)[keyof typeof ROLES]

export const ROLE_DESCRIPTIONS: Record<Role, string> = {
  OWNER: 'Full tenant, business, and subscription control.',
  ADMIN: 'Operational administration across businesses and team.',
  MANAGER: 'Campaign and lead management.',
  SALES_EXECUTIVE: 'Assigned lead management.',
}

export const PERMISSIONS = {
  'business.view': 'business.view',
  'business.create': 'business.create',
  'business.update': 'business.update',
  'business.archive': 'business.archive',
  'business.restore': 'business.restore',
  'campaign.view': 'campaign.view',
  'campaign.create': 'campaign.create',
  'campaign.update': 'campaign.update',
  'campaign.archive': 'campaign.archive',
  'campaign.activate': 'campaign.activate',
  'campaign.pause': 'campaign.pause',
  'campaign.resume': 'campaign.resume',
  'campaign.duplicate': 'campaign.duplicate',
  'lead.view': 'lead.view',
  'lead.update': 'lead.update',
  'lead.export': 'lead.export',
  'lead.discover': 'lead.discover',
  'lead.verify': 'lead.verify',
  'lead.qualify': 'lead.qualify',
  'analytics.view': 'analytics.view',
  'team.view': 'team.view',
  'team.invite': 'team.invite',
  'team.update': 'team.update',
  'team.remove': 'team.remove',
  'subscription.view': 'subscription.view',
  'subscription.manage': 'subscription.manage',
  'settings.view': 'settings.view',
  'settings.update': 'settings.update',
} as const

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS]

const ALL_PERMISSIONS = Object.values(PERMISSIONS)

export const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  OWNER: ALL_PERMISSIONS,
  ADMIN: [
    'business.view',
    'business.create',
    'business.update',
    'business.archive',
    'business.restore',
    'campaign.view',
    'campaign.create',
    'campaign.update',
    'campaign.archive',
    'campaign.activate',
    'campaign.pause',
    'campaign.resume',
    'campaign.duplicate',
    'lead.view',
    'lead.update',
    'lead.export',
    'lead.discover',
    'lead.verify',
    'lead.qualify',
    'analytics.view',
    'team.view',
    'team.invite',
    'team.update',
    'team.remove',
    'subscription.view',
    'settings.view',
    'settings.update',
  ],
  MANAGER: [
    'business.view',
    'campaign.view',
    'campaign.create',
    'campaign.update',
    'campaign.activate',
    'campaign.pause',
    'campaign.resume',
    'campaign.duplicate',
    'lead.view',
    'lead.update',
    'lead.discover',
    'lead.verify',
    'lead.qualify',
    'analytics.view',
    'team.view',
    'settings.view',
  ],
  SALES_EXECUTIVE: [
    'business.view',
    'campaign.view',
    'lead.view',
    'lead.update',
    'settings.view',
  ],
}

export function roleHasPermission(role: Role, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role]?.includes(permission) ?? false
}

export function hasRole(current: Role | null | undefined, role: Role): boolean {
  return current === role
}
