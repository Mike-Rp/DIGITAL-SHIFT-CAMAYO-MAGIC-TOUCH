import { createContext, useContext } from 'react'
import type { Session } from '@supabase/supabase-js'
import type { AppRole, PermissionKey, Profile } from '../types/database'

export type AuthState = {
  loading: boolean
  session: Session | null
  profile: Profile | null
  role: AppRole | null
  permissions: Partial<Record<PermissionKey, boolean>>
  error: string | null
  refresh: () => Promise<void>
  signOut: () => Promise<void>
}

export const AuthContext = createContext<AuthState | null>(null)

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used within AuthProvider')
  return context
}
