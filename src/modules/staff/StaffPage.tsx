import { useCallback, useEffect, useState } from 'react'
import { useAuth } from '../../auth/useAuth'
import { Button } from '../../components/ui/Button'
import { DataTable, type Column } from '../../components/ui/DataTable'
import { ErrorState, LoadingState } from '../../components/ui/States'
import { PageHeading } from '../../components/ui/PageHeading'
import { supabase } from '../../lib/supabase'
import type { AccountStatus, AppRole, PermissionKey, Profile } from '../../types/database'

type StaffRow = Profile & { role: AppRole; permissions: Partial<Record<PermissionKey, boolean>> }
const permissionNames: { key: PermissionKey; label: string }[] = [
  { key: 'pos', label: 'POS' }, { key: 'print_jobs', label: 'Print Jobs' },
  { key: 'inventory', label: 'Inventory' }, { key: 'transactions', label: 'Transactions' },
]

export function StaffPage() {
  const { session } = useAuth()
  const [rows, setRows] = useState<StaffRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [working, setWorking] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!supabase) return
    setLoading(true)
    setError(null)
    const [profiles, roles, permissions] = await Promise.all([
      supabase.from('profiles').select('*').order('created_at'),
      supabase.from('user_roles').select('user_id, role'),
      supabase.from('employee_permissions').select('user_id, permission, allowed'),
    ])
    if (profiles.error || roles.error || permissions.error) {
      setError(profiles.error?.message ?? roles.error?.message ?? permissions.error?.message ?? 'Staff could not be loaded.')
    } else {
      const roleById = new Map((roles.data ?? []).map(row => [row.user_id, row.role]))
      const permissionById = new Map<string, Partial<Record<PermissionKey, boolean>>>()
      for (const row of permissions.data ?? []) permissionById.set(row.user_id, { ...permissionById.get(row.user_id), [row.permission]: row.allowed })
      setRows((profiles.data ?? []).map(profile => ({ ...profile, role: roleById.get(profile.id) ?? 'employee', permissions: permissionById.get(profile.id) ?? {} })))
    }
    setLoading(false)
  }, [])

  useEffect(() => { void load() }, [load])

  async function setStatus(userId: string, status: AccountStatus) {
    if (!supabase) return
    setWorking(userId)
    setError(null)
    const { error: rpcError } = await supabase.rpc('set_employee_status', { target_user_id: userId, new_status: status })
    if (rpcError) setError(rpcError.message)
    else await load()
    setWorking(null)
  }

  async function setPermission(userId: string, permission: PermissionKey, allowed: boolean) {
    if (!supabase) return
    setWorking(userId)
    setError(null)
    const { error: rpcError } = await supabase.rpc('set_employee_permission', { target_user_id: userId, permission_name: permission, is_allowed: allowed })
    if (rpcError) setError(rpcError.message)
    else await load()
    setWorking(null)
  }

  const columns: Column<StaffRow>[] = [
    { key: 'person', header: 'TEAM MEMBER', render: row => <div className="staff-person"><strong>{row.display_name || (row.id === session?.user.id ? session.user.email : 'Unnamed account')}</strong><small>{row.role === 'manager' ? 'Manager' : 'Employee'}</small></div> },
    { key: 'status', header: 'STATUS', render: row => <span className={`status-pill ${row.account_status === 'active' ? 'status-active' : 'status-suspended'}`}>{row.account_status}</span> },
    { key: 'permissions', header: 'OPERATIONAL ACCESS', render: row => row.role === 'manager' ? <span className="muted-text">All modules</span> : <div className="permission-list">{permissionNames.map(({ key, label }) => <label key={key} className="permission-check"><input type="checkbox" checked={row.permissions[key] ?? true} disabled={working === row.id || row.account_status === 'suspended'} onChange={event => void setPermission(row.id, key, event.target.checked)} />{label}</label>)}</div> },
    { key: 'action', header: 'ACCOUNT', render: row => row.role === 'manager' ? <span className="muted-text">Protected</span> : <Button variant="secondary" disabled={working === row.id} onClick={() => void setStatus(row.id, row.account_status === 'active' ? 'suspended' : 'active')}>{row.account_status === 'active' ? 'Suspend' : 'Reactivate'}</Button> },
  ]

  return <div className="page-content"><PageHeading eyebrow="MANAGEMENT" title="Staff & Roles" description="Review team access and manage employee permissions." /><div className="info-strip">New employees are invited through a secure administrative workflow. Self-registration is unavailable.</div>{error && <ErrorState message={error} action={<Button variant="secondary" onClick={() => void load()}>Retry</Button>} />}<section className="panel staff-panel">{loading ? <LoadingState label="Loading staff…" /> : <DataTable rows={rows} columns={columns} keyForRow={row => row.id} emptyTitle="No team members yet" emptyDescription="Provision the first manager to begin managing staff." />}</section></div>
}
