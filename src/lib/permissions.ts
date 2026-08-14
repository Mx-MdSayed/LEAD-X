import type { Permission, Role } from '@/config/permissions'
import { roleHasPermission } from '@/config/permissions'

/**
 * Client-side permission helpers for UI gating only.
 * Server must re-verify ownership, membership, and permissions on every request.
 */
export function can(role: Role | null | undefined, permission: Permission): boolean {
  if (!role) return false
  return roleHasPermission(role, permission)
}

export function assertNever(value: never): never {
  throw new Error(`Unexpected value: ${String(value)}`)
}
