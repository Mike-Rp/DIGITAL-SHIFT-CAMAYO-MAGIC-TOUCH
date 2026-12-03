import * as Dialog from '@radix-ui/react-dialog'
import * as DropdownMenu from '@radix-ui/react-dropdown-menu'
import { ChevronDown, LogOut, Menu, Moon, Settings2, Sun, X } from 'lucide-react'
import { useState } from 'react'
import { Link, Outlet, useLocation, useSearchParams } from 'react-router-dom'
import { useAuth } from '../auth/useAuth'
import { AuthenticatedNavigation, Navigation } from '../components/navigation/Navigation'
import { CompactBrand } from '../components/branding/Brand'
import { useTheme } from '../hooks/useTheme'
import { allNav, primaryNav, secondaryNav } from '../routes/navigation'

function AccountMenu() {
  const [logoutError, setLogoutError] = useState<string | null>(null)
  const { profile, role, session, signOut } = useAuth()

  async function handleLogout() {
    setLogoutError(null)
    try { await signOut() } catch (error) { setLogoutError(error instanceof Error ? error.message : 'Could not sign out.') }
  }

  return <><DropdownMenu.Root><DropdownMenu.Trigger className="account-trigger"><span className="avatar">{(profile?.display_name || session?.user.email || 'U').charAt(0).toUpperCase()}</span><span className="account-text"><strong>{profile?.display_name || session?.user.email}</strong><small>{role === 'manager' ? 'Manager' : 'Employee'}</small></span><ChevronDown className="size-4" aria-hidden="true" /></DropdownMenu.Trigger><DropdownMenu.Portal><DropdownMenu.Content className="dropdown-content" align="end" sideOffset={8}><DropdownMenu.Label className="dropdown-label">Account</DropdownMenu.Label><DropdownMenu.Item className="dropdown-item" onSelect={() => void handleLogout()}><LogOut className="size-4" /> Sign out</DropdownMenu.Item></DropdownMenu.Content></DropdownMenu.Portal></DropdownMenu.Root>{logoutError && <span className="account-error" role="alert">{logoutError}</span>}</>
}

function timeGreeting() {
  const hour = new Date().getHours()
  return hour < 12 ? 'Good Morning' : hour < 17 ? 'Good Afternoon' : 'Good Evening'
}

function LiveDashboardGreeting() {
  const { profile, session } = useAuth()
  const firstName = (profile?.display_name || session?.user.email || 'there').split(/[\s@]/)[0]
  return <div className="dashboard-greeting"><span>Hello, {firstName}!</span><strong>{timeGreeting()}</strong></div>
}

function DashboardRange() {
  const [params, setParams] = useSearchParams()
  const range = params.get('range')
  return <label className="dashboard-range"><span className="sr-only">Dashboard date range</span><select value={range === '7d' || range === '30d' ? range : '6m'} onChange={event => setParams({ range: event.target.value })}><option value="7d">Last 7 days</option><option value="30d">Last 30 days</option><option value="6m">Last 6 months</option></select><ChevronDown size={13} aria-hidden="true" /></label>
}

export function AppLayout({ preview = false }: { preview?: boolean }) {
  const [drawerOpen, setDrawerOpen] = useState(false)
  const { theme, toggleTheme } = useTheme()
  const { pathname } = useLocation()
  const currentPath = preview ? pathname.replace(/^\/preview(?=\/|$)/, '') || '/' : pathname
  const current = allNav.find(item => item.path === currentPath)
  const dashboard = currentPath === '/'
  const navigation = (onNavigate?: () => void) => preview
    ? <Navigation onNavigate={onNavigate} primaryItems={primaryNav} secondaryItems={secondaryNav} basePath="/preview" />
    : <AuthenticatedNavigation onNavigate={onNavigate} />

  return <div className="app-shell">
    <aside className="desktop-sidebar"><CompactBrand />{navigation()}<div className="sidebar-footer"><span className="status-dot" /> {preview ? 'Design preview · no live data' : 'Workspace online'}</div></aside>
    <div className="app-column">
      <header className={dashboard ? 'topbar dashboard-topbar' : 'topbar'}>
        <div className="topbar-start">
          <Dialog.Root open={drawerOpen} onOpenChange={setDrawerOpen}>
            <Dialog.Trigger className="icon-button mobile-menu" aria-label="Open navigation"><Menu className="size-5" /></Dialog.Trigger>
            <Dialog.Portal><Dialog.Overlay className="drawer-overlay" /><Dialog.Content className="drawer-panel" aria-describedby={undefined}><Dialog.Title className="sr-only">Navigation</Dialog.Title><div className="drawer-header"><CompactBrand /><Dialog.Close className="icon-button" aria-label="Close navigation"><X className="size-5" /></Dialog.Close></div>{navigation(() => setDrawerOpen(false))}</Dialog.Content></Dialog.Portal>
          </Dialog.Root>
          {dashboard ? preview ? <div className="dashboard-greeting"><span>DigitalShift design preview</span><strong>{timeGreeting()}</strong></div> : <LiveDashboardGreeting /> : <span className="topbar-kicker">Workspace <span className="topbar-slash">/</span> <strong>{current?.label ?? 'DigitalShift'}</strong></span>}
        </div>
        <div className="topbar-actions">
          {dashboard && <DashboardRange />}
          {dashboard && <Link className="icon-button dashboard-settings-link" to={preview ? '/preview/settings' : '/settings'} aria-label="Settings" title="Settings"><Settings2 className="size-[18px]" /></Link>}
          <button className="icon-button" type="button" onClick={toggleTheme} aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`} title={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}>{theme === 'light' ? <Moon className="size-[18px]" /> : <Sun className="size-[18px]" />}</button>
          <span className="topbar-separator" />
          {preview ? <span className="preview-chip">Design preview</span> : <AccountMenu />}
        </div>
      </header>
      {preview && !dashboard && currentPath !== '/pos' && currentPath !== '/print-jobs' && currentPath !== '/inventory' && <div className="preview-notice" role="status">Design preview · No business records or account actions are loaded.</div>}
      <main className="main-content"><Outlet /></main>
    </div>
  </div>
}
