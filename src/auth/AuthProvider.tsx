import { useCallback, useEffect, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'
import type { AppRole, PermissionKey, Profile } from '../types/database'
import { AuthContext } from './useAuth'

export function AuthProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true)
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [role, setRole] = useState<AppRole | null>(null)
  const [permissions, setPermissions] = useState<Partial<Record<PermissionKey, boolean>>>({})
  const [error, setError] = useState<string | null>(null)

  const loadUser = useCallback(async (nextSession: Session | null) => {
    setSession(nextSession)
    setProfile(null)
    setRole(null)
    setPermissions({})
    setError(null)
    if (!nextSession || !supabase) {
      setLoading(false)
      return
    }
    setLoading(true)
    const userId = nextSession.user.id
    const [profileResult, roleResult, permissionResult] = await Promise.all([
      supabase.from('profiles').select('*').eq('id', userId).single(),
      supabase.from('user_roles').select('role').eq('user_id', userId).maybeSingle(),
      supabase.from('employee_permissions').select('permission, allowed').eq('user_id', userId),
    ])
    if (profileResult.error || roleResult.error || permissionResult.error) {
      setError(profileResult.error?.message ?? roleResult.error?.message ?? permissionResult.error?.message ?? 'Account could not be loaded.')
    } else {
      setProfile(profileResult.data)
      setRole(roleResult.data?.role ?? null)
      setPermissions(Object.fromEntries((permissionResult.data ?? []).map(({ permission, allowed }) => [permission, allowed])))
    }
    setLoading(false)
  }, [])

  useEffect(() => {
    if (!supabase) {
      setLoading(false)
      return
    }
    let mounted = true
    void supabase.auth.getSession().then(({ data, error: sessionError }) => {
      if (!mounted) return
      if (sessionError) {
        setError(sessionError.message)
        setLoading(false)
      } else {
        void loadUser(data.session)
      }
    })
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (event === 'INITIAL_SESSION') return
      // Supabase advises doing follow-up API work outside the auth callback.
      setTimeout(() => { if (mounted) void loadUser(nextSession) }, 0)
    })
    return () => { mounted = false; subscription.unsubscribe() }
  }, [loadUser])

  const refresh = useCallback(async () => {
    if (!supabase) return
    const { data, error: sessionError } = await supabase.auth.getSession()
    if (sessionError) {
      setError(sessionError.message)
      return
    }
    await loadUser(data.session)
  }, [loadUser])

  const signOut = useCallback(async () => {
    if (!supabase) return
    const { error: signOutError } = await supabase.auth.signOut()
    if (signOutError) throw signOutError
    await loadUser(null)
  }, [loadUser])

  return <AuthContext.Provider value={{ loading, session, profile, role, permissions, error, refresh, signOut }}>{children}</AuthContext.Provider>
}
