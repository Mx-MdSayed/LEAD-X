import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '@/hooks/useAuth'
import { LoadingState } from '@/components/ui'
import type { Permission } from '@/config/permissions'

export function RequireAuth() {
  const { session, loading } = useAuth()
  const location = useLocation()

  if (loading) return <LoadingState label="Checking session…" className="min-h-screen" />
  if (!session) {
    return <Navigate to="/unauthorized" replace state={{ from: location.pathname }} />
  }

  return <Outlet />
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
