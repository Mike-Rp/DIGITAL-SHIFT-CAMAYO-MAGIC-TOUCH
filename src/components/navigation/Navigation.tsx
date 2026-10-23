import { NavLink } from 'react-router-dom'
import { primaryNav, secondaryNav, type NavItem } from '../../routes/navigation'
import { canAccess } from '../../auth/permissions'
import { useAuth } from '../../auth/useAuth'

function NavigationTile({ item, onNavigate, basePath }: { item: NavItem; onNavigate?: () => void; basePath: string }) {
  const Icon = item.icon
  const path = item.path === '/' ? basePath || '/' : `${basePath}${item.path}`
  return <NavLink to={path} end={item.path === '/'} onClick={onNavigate} className={({ isActive }) => `nav-tile ${isActive ? 'nav-tile-active' : ''}`} title={item.description}>
    <Icon className="size-[19px]" strokeWidth={1.8} aria-hidden="true" />
    <span>{item.label}</span>
  </NavLink>
}

export function Navigation({ onNavigate, primaryItems, secondaryItems, basePath = '' }: { onNavigate?: () => void; primaryItems: NavItem[]; secondaryItems: NavItem[]; basePath?: string }) {
  return <nav aria-label="Main navigation" className="nav-content">
    <div className="nav-grid">{primaryItems.map(item => <NavigationTile key={item.path} item={item} onNavigate={onNavigate} basePath={basePath} />)}</div>
    <div className="nav-divider" />
    <div className="nav-section-label">MANAGEMENT</div>
    <div className="nav-secondary">{secondaryItems.map(item => <NavigationTile key={item.path} item={item} onNavigate={onNavigate} basePath={basePath} />)}</div>
  </nav>
}

export function AuthenticatedNavigation({ onNavigate }: { onNavigate?: () => void }) {
  const { role, permissions } = useAuth()
  return <Navigation onNavigate={onNavigate} primaryItems={primaryNav.filter(item => canAccess(role, item.area, permissions))} secondaryItems={secondaryNav.filter(item => canAccess(role, item.area, permissions))} />
}
