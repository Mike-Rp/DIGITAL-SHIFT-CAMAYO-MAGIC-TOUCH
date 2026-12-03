import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../auth/useAuth'
import { canAccess, type Area } from '../auth/permissions'
import { LoadingState } from '../components/ui/States'

export function ProtectedRoute({ area, unauthenticatedTo }: { area?: Area; unauthenticatedTo?: string }) {
  const { loading, session, profile, role, permissions, error } = useAuth()
  const location = useLocation()
  if (loading) return <div className="full-page"><LoadingState label="Restoring your workspace…" /></div>
  if (!session) return <Navigate to={unauthenticatedTo ?? '/login'} state={unauthenticatedTo ? undefined : { from: location.pathname }} replace />
  if (error) return <div className="full-page"><div className="message-panel"><h1>Account unavailable</h1><p>{error}</p></div></div>
  if (!profile || !role) return <Navigate to="/unauthorized" replace />
  if (profile.account_status !== 'active') return <Navigate to="/unauthorized" replace />
  if (area && !canAccess(role, area, permissions)) return <Navigate to="/unauthorized" replace />
  return <Outlet />
}
