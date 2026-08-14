/**
 * Role & permission architecture.
 * Authorization must be enforced server-side; this config drives UI gating only.
 */

export const ROLES = {
  OWNER: 'OWNER',
  ADMIN: 'ADMIN',
  MANAGER: 'MANAGER',
  SALES_EXECUTIVE: 'SALES_EXECUTIVE',
} as const

export type Role = (typeof ROLES)[keyof typeof ROLES]

export const PERMISSIONS = {
  'business.view': 'business.view',
  'business.create': 'business.create',
  'business.update': 'business.update',
  'business.archive': 'business.archive',
  'campaign.view': 'campaign.view',
  'campaign.create': 'campaign.create',
  'campaign.update': 'campaign.update',
  'campaign.pause': 'campaign.pause',
  'campaign.resume': 'campaign.resume',
  'campaign.archive': 'campaign.archive',
  'lead.view': 'lead.view',
  'lead.update': 'lead.update',
  'lead.export': 'lead.export',
  'analytics.view': 'analytics.view',
  'team.view': 'team.view',
  'team.invite': 'team.invite',
  'team.update': 'team.update',
  'team.remove': 'team.remove',
  'subscription.view': 'subscription.view',
  'subscription.manage': 'subscription.manage',
} as const

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS]

const ALL_PERMISSIONS = Object.values(PERMISSIONS)

export const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  OWNER: ALL_PERMISSIONS,
  ADMIN: ALL_PERMISSIONS,
  MANAGER: [
    'business.view',
    'business.update',
    'campaign.view',
    'campaign.create',
    'campaign.update',
    'campaign.pause',
    'campaign.resume',
    'lead.view',
    'lead.update',
    'lead.export',
    'analytics.view',
    'team.view',
    'subscription.view',
  ],
  SALES_EXECUTIVE: [
    'business.view',
    'campaign.view',
    'lead.view',
    'lead.update',
    'analytics.view',
    'subscription.view',
  ],
}

export function roleHasPermission(role: Role, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role]?.includes(permission) ?? false
}
