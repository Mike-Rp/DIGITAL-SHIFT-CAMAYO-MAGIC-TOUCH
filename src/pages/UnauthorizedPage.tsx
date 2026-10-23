import { ShieldAlert } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { useState } from 'react'
import { useAuth } from '../auth/useAuth'

export function UnauthorizedPage() {
  const { profile, role, session, signOut } = useAuth()
  const navigate = useNavigate()
  const [error, setError] = useState<string | null>(null)

  async function handleSignOut() {
    try { await signOut(); navigate('/login', { replace: true }) }
    catch (signOutError) { setError(signOutError instanceof Error ? signOutError.message : 'Could not sign out.') }
  }

  return <div className="full-page"><div className="message-panel"><div className="message-icon"><ShieldAlert className="size-6" /></div><h1>Access unavailable</h1><p>{profile?.account_status === 'suspended' ? 'This account is suspended. Contact your manager.' : 'Your account does not have permission to open this area.'}</p>{error && <div className="form-error mt-4" role="alert">{error}</div>}<div className="message-actions">{profile?.account_status === 'active' && role && <Link className="btn btn-primary" to="/">Go to dashboard</Link>}{session && <button className="btn btn-secondary" onClick={() => void handleSignOut()}>Sign out</button>}</div></div></div>
}
