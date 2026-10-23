import type { AppRole, PermissionKey } from '../types/database'

export type Area = 'dashboard' | PermissionKey | 'reports' | 'services' | 'equipment' | 'staff' | 'settings'

export const employeeDefaults: Record<PermissionKey, boolean> = {
  pos: true,
  print_jobs: true,
  inventory: true,
  transactions: true,
}

export function canAccess(
  role: AppRole | null,
  area: Area,
  overrides: Partial<Record<PermissionKey, boolean>> = {},
): boolean {
  if (!role) return false
  if (role === 'manager') return true
  if (area === 'dashboard' || area === 'settings') return true
  if (area in employeeDefaults) {
    const key = area as PermissionKey
    return overrides[key] ?? employeeDefaults[key]
  }
  return false
}
