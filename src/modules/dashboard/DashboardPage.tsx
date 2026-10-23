import { AlertTriangle, ArrowUpRight, CheckCircle2, PackagePlus, PackageSearch, Printer, ShoppingCart } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { canAccess, type Area } from '../../auth/permissions'
import { useAuth } from '../../auth/useAuth'
import type { AppRole, PermissionKey } from '../../types/database'
import { formatPeso, getLiveDashboardSnapshot, queueLabels, type DashboardRange, type DashboardSnapshot } from './dashboardData'
import { previewDashboard } from './previewData'
import './dashboard.css'

const actions = [
  { label: 'Add Service', path: '/services', area: 'services', icon: PackagePlus, color: 'green' },
  { label: 'New Sale', path: '/pos', area: 'pos', icon: ShoppingCart, color: 'yellow' },
  { label: 'Record Stock', path: '/inventory', area: 'inventory', icon: PackageSearch, color: 'orange' },
  { label: 'New Print Job', path: '/print-jobs', area: 'print_jobs', icon: Printer, color: 'blue' },
] as const

function PeriodSelect({ range, onChange, label }: { range: DashboardRange; onChange: (range: DashboardRange) => void; label: string }) {
  return <label className="dash-period"><span className="sr-only">{label} period</span><select value={range} onChange={event => onChange(event.target.value as DashboardRange)}><option value="7d">7 days</option><option value="30d">30 days</option><option value="6m">6 months</option></select></label>
}

function QuickActions({ basePath, role, permissions }: { basePath: string; role: AppRole | null; permissions: Partial<Record<PermissionKey, boolean>> }) {
  return <div className="dash-left-stack"><div className="dash-actions" aria-label="Quick actions">{actions.map(({ label, path, area, icon: Icon, color }) => {
    const allowed = Boolean(basePath) || canAccess(role, area as Area, permissions)
    return allowed ? <Link key={label} className={`dash-action dash-action-${color}`} to={`${basePath}${path}`} title={`${label}: opens its module. Creation workflow is not available yet.`}><span className="dash-action-icon"><Icon size={18} strokeWidth={1.8} aria-hidden="true" /></span><span>{label}</span></Link> : <span key={label} className={`dash-action dash-action-${color} dash-action-disabled`} aria-label={`${label} unavailable for your role`}><span className="dash-action-icon"><Icon size={18} strokeWidth={1.8} aria-hidden="true" /></span><span>{label}</span></span>
  })}</div><p className="dash-action-note">Creation tools are coming soon. Tiles open their modules.</p></div>
}

function KpiCards({ data }: { data: DashboardSnapshot }) {
  const kpis = [
    { label: 'Sales Today', value: data.salesToday === null ? '—' : formatPeso(data.salesToday) },
    { label: 'Orders Today', value: data.ordersToday === null ? '—' : data.ordersToday.toLocaleString('en-PH') },
    { label: 'Active Print Jobs', value: data.activePrintJobs === null ? '—' : data.activePrintJobs.toLocaleString('en-PH') },
    { label: 'Outstanding Payments', value: data.outstandingPayments === null ? '—' : formatPeso(data.outstandingPayments) },
  ]
  return <div className="dash-kpis">{kpis.map(kpi => <section className="dash-kpi" key={kpi.label}><span>{kpi.label}</span><strong>{kpi.value}</strong>{!data.available && <small>Data source pending</small>}</section>)}</div>
}

function TopServices({ data, basePath, canSeeInventory }: { data: DashboardSnapshot; basePath: string; canSeeInventory: boolean }) {
  const total = data.services.reduce((sum, service) => sum + service.quantity, 0)
  const colors = ['#0B5247', '#2EB99D', '#B9DDC7', '#A6B2AD']
  return <section className="dash-panel dash-services"><div className="dash-panel-head"><h2>Top Printing Services This Week</h2><span className="dash-soft-tag">This week</span></div><div className="dash-service-content">{total ? <><div className="dash-proportion" aria-label={`${total} completed order items across the top four services`}>{data.services.map((service, index) => <span key={service.name} style={{ width: `${service.quantity / total * 100}%`, background: colors[index] }} />)}</div><div className="dash-proportion-ends"><span>0%</span><span>100%</span></div><div className="dash-service-list">{data.services.map((service, index) => <div className="dash-service-item" key={service.name}><span className="dash-service-name"><i style={{ background: colors[index] }} />{service.name}</span><small>{service.quantity} completed items</small></div>)}</div></> : <div className="dash-panel-empty">Service rankings will appear after completed order items are recorded.</div>}</div><div className={`dash-alert ${data.lowStockCount ? 'dash-alert-warning' : ''}`}>{data.lowStockCount ? <AlertTriangle size={18} aria-hidden="true" /> : <CheckCircle2 size={18} aria-hidden="true" />}<span>{data.lowStockCount ? `${data.lowStockCount} printing materials are running low.` : data.available ? 'No low-stock alerts.' : 'Stock alerts will appear when inventory is available.'}</span>{data.lowStockCount && canSeeInventory && <Link to={`${basePath}/inventory`}>Review</Link>}</div></section>
}

function ProductionQueue({ data, basePath, canSeeJobs }: { data: DashboardSnapshot; basePath: string; canSeeJobs: boolean }) {
  return <section className="dash-panel dash-queue"><div className="dash-panel-head"><h2>Today's Production Queue</h2></div><div className="dash-queue-list">{(Object.entries(queueLabels) as [keyof typeof queueLabels, string][]).map(([status, label]) => {
    const row = data.queue.find(item => item.status === status)
    return <div className="dash-queue-row" key={status}><div className="dash-queue-row-top"><strong>{label}</strong>{canSeeJobs && <Link to={`${basePath}/print-jobs?status=${status}`} aria-label={`View all ${label.toLowerCase()} print jobs`}>View All <ArrowUpRight size={11} aria-hidden="true" /></Link>}</div><div className="dash-queue-row-meta"><span>{row ? `${row.count} ${row.count === 1 ? 'job' : 'jobs'}` : 'No data yet'}</span>{row?.overdue ? <em>{row.overdue} overdue</em> : null}</div></div>
  })}</div></section>
}

function SalesPerformance({ data, range, setRange }: { data: DashboardSnapshot; range: DashboardRange; setRange: (range: DashboardRange) => void }) {
  const points = data.sales[range]
  const revenue = points.reduce((sum, point) => sum + point.current, 0)
  const orders = data.orderCount[range]
  return <section className="dash-panel dash-sales"><div className="dash-panel-head"><div><h2>Sales Performance</h2><p>Confirmed revenue by period</p></div><PeriodSelect range={range} onChange={setRange} label="Sales performance" /></div><div className="dash-sales-value">{points.length ? formatPeso(revenue) : '—'}<span>{points.length ? 'Current period' : 'No sales data'}</span></div><div className="dash-line-chart">{points.length ? <ResponsiveContainer width="100%" height="100%"><LineChart data={points} margin={{ top: 8, right: 10, bottom: 0, left: -18 }}><CartesianGrid vertical={false} stroke="var(--line)" strokeDasharray="3 4" /><XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: 'var(--muted)', fontSize: 14 }} dy={7} /><YAxis tickLine={false} axisLine={false} tick={{ fill: 'var(--muted)', fontSize: 14 }} tickFormatter={value => formatPeso(Number(value), true)} /><Tooltip formatter={(value, name) => [formatPeso(Number(value)), name === 'current' ? 'Current period' : 'Previous period']} contentStyle={{ border: '1px solid var(--line)', borderRadius: 9, boxShadow: '0 8px 24px #0b2a1d16', fontSize: 14 }} /><Line type="monotone" dataKey="current" stroke="#2EB99D" strokeWidth={2.5} dot={false} activeDot={{ r: 4 }} isAnimationActive={false} /><Line type="monotone" dataKey="previous" stroke="#129AF3" strokeWidth={2} dot={false} activeDot={{ r: 4 }} isAnimationActive={false} /></LineChart></ResponsiveContainer> : <div className="dash-chart-empty">Revenue history will appear when confirmed sales are available.</div>}</div><div className="dash-sales-footer"><div><small>Revenue</small><strong>{points.length ? formatPeso(revenue) : '—'}</strong></div><div><small>Total Orders</small><strong>{orders === null ? '—' : orders}</strong></div><div><small>Average Order Value</small><strong>{orders && points.length ? formatPeso(revenue / orders) : '—'}</strong></div><div className="dash-chart-legend"><span><i className="dash-dot-current" />Current</span><span><i className="dash-dot-previous" />Previous</span></div></div></section>
}

function OrderSources({ data, range, setRange }: { data: DashboardSnapshot; range: DashboardRange; setRange: (range: DashboardRange) => void }) {
  const sources = data.sources[range]
  const colors = ['#2EB99D', '#0B5247', '#D9E9C7']
  return <section className="dash-panel dash-sources"><div className="dash-panel-head"><div><h2>Order Sources</h2><p>Manually recorded order source</p></div><PeriodSelect range={range} onChange={setRange} label="Order sources" /></div><div className="dash-bar-chart">{sources.length ? <ResponsiveContainer width="100%" height="100%"><BarChart data={sources} margin={{ top: 30, right: 8, bottom: 0, left: 8 }}><CartesianGrid vertical={false} stroke="var(--line)" strokeOpacity={0.55} /><XAxis dataKey="name" tickLine={false} axisLine={false} tick={{ fill: 'var(--muted)', fontSize: 14 }} dy={6} /><YAxis hide /><Tooltip formatter={value => [`${value} orders`, 'Recorded orders']} cursor={{ fill: 'var(--soft)' }} contentStyle={{ border: '1px solid var(--line)', borderRadius: 9, fontSize: 14 }} /><Bar dataKey="count" radius={[5, 5, 0, 0]} maxBarSize={86} label={{ position: 'top', fill: 'var(--muted)', fontSize: 14 }} isAnimationActive={false}>{sources.map((source, index) => <Cell key={source.name} fill={colors[index % colors.length]} />)}</Bar></BarChart></ResponsiveContainer> : <div className="dash-chart-empty">Order sources will appear when orders record a source.</div>}</div></section>
}

function DashboardContent({ mode, role, permissions }: { mode: 'live' | 'preview'; role: AppRole | null; permissions: Partial<Record<PermissionKey, boolean>> }) {
  const [params, setParams] = useSearchParams()
  const range: DashboardRange = params.get('range') === '7d' || params.get('range') === '30d' ? params.get('range') as DashboardRange : '6m'
  const setRange = (next: DashboardRange) => setParams({ range: next })
  const data = mode === 'preview' ? previewDashboard : getLiveDashboardSnapshot()
  const basePath = mode === 'preview' ? '/preview' : ''
  const canSeeJobs = mode === 'preview' || canAccess(role, 'print_jobs', permissions)
  const canSeeInventory = mode === 'preview' || canAccess(role, 'inventory', permissions)
  return <div className="dashboard-page">{mode === 'live' && !data.available && <div className="dash-live-notice" role="status">Operational data is not available yet. Sales, orders, print jobs and inventory will populate this dashboard when those modules are connected.</div>}{mode === 'preview' && <div className="dash-preview-label">DEMONSTRATION DATA · These figures are for layout review only.</div>}<div className="dash-upper"><div className="dash-left"><QuickActions basePath={basePath} role={role} permissions={permissions} /><KpiCards data={data} /></div><TopServices data={data} basePath={basePath} canSeeInventory={canSeeInventory} /><ProductionQueue data={data} basePath={basePath} canSeeJobs={canSeeJobs} /></div><div className="dash-lower"><SalesPerformance data={data} range={range} setRange={setRange} /><OrderSources data={data} range={range} setRange={setRange} /></div></div>
}

function LiveDashboard() {
  const { role, permissions } = useAuth()
  return <DashboardContent mode="live" role={role} permissions={permissions} />
}

export function DashboardPage({ mode }: { mode: 'live' | 'preview' }) {
  return mode === 'preview' ? <DashboardContent mode="preview" role={null} permissions={{}} /> : <LiveDashboard />
}
