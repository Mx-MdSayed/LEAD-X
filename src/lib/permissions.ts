import type { Permission, Role } from '@/config/permissions'
import { roleHasPermission, hasRole as roleEquals } from '@/config/permissions'
import { permissionService } from '@/services/permissions/permissionService'

/**
 * Client-side permission helpers for UI gating only.
 * Services re-verify ownership, membership, and permissions on every operation.
 */
export function hasPermission(
  role: Role | null | undefined,
  permission: Permission,
): boolean {
  if (!role) return false
  return roleHasPermission(role, permission)
}

export function hasRole(role: Role | null | undefined, expected: Role): boolean {
  return roleEquals(role, expected)
}

export function canAccess(permission: Permission): boolean {
  return permissionService.canAccess(permission)
}

/** @deprecated Prefer hasPermission */
export function can(role: Role | null | undefined, permission: Permission): boolean {
  return hasPermission(role, permission)
}

export function assertNever(value: never): never {
  throw new Error(`Unexpected value: ${String(value)}`)
}
