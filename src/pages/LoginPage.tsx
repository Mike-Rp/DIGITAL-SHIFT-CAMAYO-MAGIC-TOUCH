import { useState, type FormEvent } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { ArrowRight, LockKeyhole } from 'lucide-react'
import { useAuth } from '../auth/useAuth'
import { Button } from '../components/ui/Button'
import { FormField } from '../components/ui/FormField'
import { LoadingState } from '../components/ui/States'
import { isSupabaseConfigured, supabase } from '../lib/supabase'
import { CompactBrand, FullBrand } from '../components/branding/Brand'

export function LoginPage() {
  const { session, loading } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const destination = typeof location.state?.from === 'string' && location.state.from.startsWith('/') && !location.state.from.startsWith('//') ? location.state.from : '/'

  if (loading) return <div className="full-page"><LoadingState /></div>
  if (session) return <Navigate to={destination} replace />

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase) return
    setSubmitting(true)
    setError(null)
    const { error: signInError } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
    setSubmitting(false)
    if (signInError) setError(signInError.message)
    else navigate(destination, { replace: true })
  }

  return <div className="login-screen"><div className="login-aside"><div className="login-brand"><FullBrand className="login-brand-full" /><CompactBrand className="login-brand-compact" /></div><div className="login-aside-copy"><span className="eyebrow">CAMAYO MAGIC TOUCH</span><h2>One workspace.<br />A clearer day.</h2><p>Point of sale, print production, and inventory in a calm, connected workspace.</p></div><div className="login-aside-footer">Computer Services · Philippines</div></div><main className="login-main"><div className="login-form-wrap"><div className="login-lock"><LockKeyhole className="size-5" /></div><span className="eyebrow text-teal-700">WELCOME BACK</span><h1>Sign in to your workspace</h1><p className="login-intro">Use the account provided by your manager.</p>{!isSupabaseConfigured ? <div className="form-error" role="alert">Supabase configuration is missing. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in .env.local.</div> : <form onSubmit={event => void handleSubmit(event)} className="login-form"><FormField label="Email address" name="email" type="email" autoComplete="email" value={email} onChange={event => setEmail(event.target.value)} required placeholder="you@example.com" /><FormField label="Password" name="password" type="password" autoComplete="current-password" value={password} onChange={event => setPassword(event.target.value)} required placeholder="Enter your password" />{error && <div className="form-error" role="alert">{error}</div>}<Button type="submit" disabled={submitting} className="w-full justify-center">{submitting ? 'Signing in…' : 'Sign in'} <ArrowRight className="size-4" /></Button></form>}<p className="login-help">Need access? Contact your manager.</p></div></main></div>
}
