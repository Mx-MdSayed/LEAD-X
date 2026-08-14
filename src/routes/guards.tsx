import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '@/hooks/useAuth'
import { LoadingState } from '@/components/ui'

export function RequireAuth() {
  const { session, loading } = useAuth()
  const location = useLocation()

  if (loading) return <LoadingState label="Checking session…" className="min-h-screen" />
  if (!session) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />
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
