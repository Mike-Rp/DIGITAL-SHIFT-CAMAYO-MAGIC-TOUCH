import { BarChart3, Boxes, CreditCard, FileText, LayoutDashboard, MonitorCog, Printer, Settings2, ShoppingCart, UsersRound, type LucideIcon } from 'lucide-react'
import type { Area } from '../auth/permissions'

export type NavItem = { label: string; path: string; area: Area; icon: LucideIcon; description: string }

export const primaryNav: NavItem[] = [
  { label: 'Dashboard', path: '/', area: 'dashboard', icon: LayoutDashboard, description: 'Your workspace overview' },
  { label: 'Point of Sale', path: '/pos', area: 'pos', icon: ShoppingCart, description: 'Checkout workspace' },
  { label: 'Print Jobs', path: '/print-jobs', area: 'print_jobs', icon: Printer, description: 'Production queue' },
  { label: 'Inventory', path: '/inventory', area: 'inventory', icon: Boxes, description: 'Stock and supplies' },
  { label: 'Transactions', path: '/transactions', area: 'transactions', icon: CreditCard, description: 'Sales and payments' },
  { label: 'Reports & Analytics', path: '/reports', area: 'reports', icon: BarChart3, description: 'Business performance' },
]

export const secondaryNav: NavItem[] = [
  { label: 'Services & Pricing', path: '/services', area: 'services', icon: FileText, description: 'Service catalog' },
  { label: 'Equipment', path: '/equipment', area: 'equipment', icon: MonitorCog, description: 'Equipment register' },
  { label: 'Staff & Roles', path: '/staff', area: 'staff', icon: UsersRound, description: 'Team access' },
  { label: 'Settings', path: '/settings', area: 'settings', icon: Settings2, description: 'Workspace settings' },
]

export const allNav = [...primaryNav, ...secondaryNav]
