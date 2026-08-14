import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '@/hooks/useAuth'
import { LoadingState } from '@/components/ui'
import type { Permission, Role } from '@/config/permissions'

/** Authenticated session required (UX only — backend still enforces). */
export function RequireAuth() {
  const { session, loading } = useAuth()
  const location = useLocation()

  if (loading) return <LoadingState label="Checking session…" className="min-h-screen" />
  if (!session) {
    return <Navigate to="/unauthorized" replace state={{ from: location.pathname }} />
  }

  return <Outlet />
}

export function AuthenticatedRoute() {
  return <RequireAuth />
}

export function RequireOnboardingComplete() {
  const { session, onboarding, loading } = useAuth()
  const location = useLocation()

  if (loading) return <LoadingState label="Loading…" className="min-h-screen" />
  if (!session) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />
  }
  if (onboarding && !onboarding.completed) {
    return <Navigate to="/onboarding" replace />
  }

  return <Outlet />
}

export function RequirePermission({ permission }: { permission: Permission }) {
  const { can, loading } = useAuth()
  if (loading) return <LoadingState />
  if (!can(permission)) {
    return <Navigate to="/app/dashboard" replace />
  }
  return <Outlet />
}

export function PermissionRoute({ permission }: { permission: Permission }) {
  return <RequirePermission permission={permission} />
}

export function RequireRole({ roles }: { roles: Role[] }) {
  const { session, loading } = useAuth()
  if (loading) return <LoadingState />
  const role = session?.membership.role
  if (!role || !roles.includes(role)) {
    return <Navigate to="/app/dashboard" replace />
  }
  return <Outlet />
}

/** Customer OWNER or ADMIN (not platform admin). */
export function RequireAdmin() {
  return <RequireRole roles={['OWNER', 'ADMIN']} />
}

export function AdminRoute() {
  return <RequireAdmin />
}

/** Customer workspace OWNER. */
export function RequireOwner() {
  return <RequireRole roles={['OWNER']} />
}

export function OwnerRoute() {
  return <RequireOwner />
}

/** Platform LeadX administrator (isSuperAdmin) — separate from customer OWNER. */
export function RequireSuperAdmin() {
  const { session, loading } = useAuth()
  const location = useLocation()

  if (loading) return <LoadingState label="Checking permissions…" className="min-h-screen" />
  if (!session) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />
  }
  if (!session.user.isSuperAdmin) {
    return <Navigate to="/app/dashboard" replace />
  }

  return <Outlet />
}
