import * as Dialog from '@radix-ui/react-dialog'
import { CalendarClock, ChevronDown, CircleAlert, ClipboardList, Plus, Printer, Search, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../auth/useAuth'
import { Button } from '../../components/ui/Button'
import { ErrorState, LoadingState } from '../../components/ui/States'
import { configureEquipment, listPrintJobs, loadPrintJobOptions,
  type Equipment, type JobFilters, type JobList, type PrintJobRow,
  type ServiceOption, type StaffOption } from './printJobsApi'
import { PrintJobDrawer } from './PrintJobDrawer'
import { listPreviewJobs, previewEquipment, previewServices, previewStaff } from './printJobsPreview'
import { dueRange, formatDue, statusLabel, summarizeSpecifications, type ProductionStatus } from './printJobsUtils'
import './printJobs.css'

const blank: JobList = { jobs: [], total: 0,
  summary: { queued: 0, in_production: 0, ready_for_pickup: 0, overdue: 0,
    all: 0, quality_check: 0, completed: 0 } }
const tabs = [
  { value: 'all', label: 'All Jobs', count: 'all' },
  { value: 'queued', label: 'Queued', count: 'queued' },
  { value: 'in_production', label: 'In Production', count: 'in_production' },
  { value: 'quality_check', label: 'Quality Check', count: 'quality_check' },
  { value: 'ready_for_pickup', label: 'Ready', count: 'ready_for_pickup' },
  { value: 'completed', label: 'Completed', count: 'completed' },
] as const
const statusOptions: ProductionStatus[] = ['awaiting_artwork', 'awaiting_approval', 'queued',
  'in_production', 'quality_check', 'ready_for_pickup', 'on_hold',
  'needs_revision', 'released', 'completed', 'cancelled']

function EquipmentDialog({ open, onOpenChange, equipment, onSaved }: {
  open: boolean; onOpenChange: (value: boolean) => void; equipment: Equipment[]; onSaved: () => Promise<void>
}) {
  const [selected, setSelected] = useState('')
  const [name, setName] = useState('')
  const [status, setStatus] = useState<Equipment['status']>('operational')
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  function select(id: string) {
    setSelected(id)
    const item = equipment.find(entry => entry.id === id)
    setName(item?.name ?? ''); setStatus(item?.status ?? 'operational'); setNotes(item?.notes ?? '')
  }
  async function save(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError('')
    try { await configureEquipment({ id: selected || undefined, name, status, notes })
      await onSaved(); onOpenChange(false) }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Equipment could not be saved.') }
    finally { setBusy(false) }
  }
  return <Dialog.Root open={open} onOpenChange={onOpenChange}><Dialog.Portal>
    <Dialog.Overlay className="pj-overlay" /><Dialog.Content className="pj-setup" aria-describedby="pj-equipment-description">
      <div className="pj-drawer-header"><div><Dialog.Title>Production equipment</Dialog.Title>
        <Dialog.Description id="pj-equipment-description">Configure real shop machines and their availability.</Dialog.Description></div>
        <Dialog.Close className="icon-button" aria-label="Close equipment setup"><X size={19} /></Dialog.Close></div>
      <form className="pj-setup-form" onSubmit={event => void save(event)}>
        <label className="pj-field">Machine<select value={selected} onChange={event => select(event.target.value)}>
          <option value="">Add new machine</option>{equipment.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label className="pj-field">Name<input value={name} onChange={event => setName(event.target.value)} required minLength={2} maxLength={100} /></label>
        <label className="pj-field">Availability<select value={status} onChange={event => setStatus(event.target.value)}>
          <option value="operational">Operational</option><option value="under_maintenance">Under maintenance</option>
          <option value="unavailable">Unavailable</option></select></label>
        <label className="pj-field">Notes<textarea value={notes} onChange={event => setNotes(event.target.value)} rows={3} maxLength={2000} /></label>
        {error && <p className="pj-error" role="alert">{error}</p>}
        <div className="pj-form-actions"><Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save machine'}</Button></div>
      </form>
    </Dialog.Content></Dialog.Portal></Dialog.Root>
}

function PrintJobsWorkspace({ preview, manager, userId }: {
  preview: boolean; manager: boolean; userId?: string
}) {
  const [params, setParams] = useSearchParams()
  const status = params.get('status') ?? 'all'
  const selectedId = params.get('job') ?? ''
  const orderView = params.get('view') === 'order'
  const [search, setSearch] = useState('')
  const [settledSearch, setSettledSearch] = useState('')
  const [priority, setPriority] = useState('')
  const [assigned, setAssigned] = useState('')
  const [service, setService] = useState('')
  const [equipmentId, setEquipmentId] = useState('')
  const [period, setPeriod] = useState('')
  const [customFrom, setCustomFrom] = useState('')
  const [customTo, setCustomTo] = useState('')
  const [sort, setSort] = useState('queue')
  const [overdueOnly, setOverdueOnly] = useState(false)
  const [page, setPage] = useState(0)
  const [refresh, setRefresh] = useState(0)
  const [result, setResult] = useState<JobList>(blank)
  const [loading, setLoading] = useState(!preview)
  const [error, setError] = useState('')
  const [staff, setStaff] = useState<StaffOption[]>(preview ? previewStaff : [])
  const [services, setServices] = useState<ServiceOption[]>(preview ? previewServices : [])
  const [equipment, setEquipment] = useState<Equipment[]>(preview ? previewEquipment : [])
  const [setupOpen, setSetupOpen] = useState(false)
  const basePath = preview ? '/preview' : ''
  const productionPath = `${basePath}/pos?intent=print-job`
  const range = dueRange(period, new Date(), customFrom, customTo)
  const filters = useMemo<JobFilters>(() => ({
    search: settledSearch || undefined, status, priority: priority || undefined,
    assigned_to: assigned || undefined, service_id: service || undefined,
    equipment_id: equipmentId || undefined, overdue: overdueOnly || undefined,
    sort, due_from: range?.from, due_to: range?.to,
  }), [settledSearch, status, priority, assigned, service, equipmentId,
    overdueOnly, sort, range?.from, range?.to])
  const reloadOptions = useCallback(async () => {
    if (preview) return
    const options = await loadPrintJobOptions()
    setStaff(options.staff); setServices(options.services); setEquipment(options.equipment)
  }, [preview])

  useEffect(() => { const timer = window.setTimeout(() => setSettledSearch(search.trim()), 250)
    return () => window.clearTimeout(timer) }, [search])
  useEffect(() => {
    if (preview) return
    void reloadOptions().catch(reason => setError(reason instanceof Error ? reason.message : 'Could not load filters.'))
  }, [preview, reloadOptions, refresh])
  useEffect(() => {
    let active = true
    setLoading(true); setError('')
    const next = preview ? Promise.resolve(listPreviewJobs(filters, page)) : listPrintJobs(filters, page)
    void next.then(data => { if (active) setResult(data) })
      .catch(reason => { if (active) setError(reason instanceof Error ? reason.message : 'Could not load print jobs.') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [preview, filters, page, refresh])
  function patchParams(values: Record<string, string | null>) {
    const next = new URLSearchParams(params)
    for (const [key, value] of Object.entries(values)) { if (value) next.set(key, value); else next.delete(key) }
    setParams(next)
  }
  function chooseStatus(value: string) {
    patchParams({ status: value === 'all' ? null : value })
    setOverdueOnly(false); setPage(0)
  }
  function reset() {
    setSearch(''); setSettledSearch(''); setPriority(''); setAssigned(''); setService('')
    setEquipmentId(''); setPeriod(''); setCustomFrom(''); setCustomTo('')
    setSort('queue'); setOverdueOnly(false); setPage(0)
    patchParams({ status: null })
  }
  function openJob(job: PrintJobRow) { patchParams({ job: job.id, view: null }) }
  const summary = result.summary

  return <div className="pj-page">
    <div className="pj-page-head"><div><span className="pj-eyebrow">PRODUCTION WORKSPACE</span>
      <h1>Print Jobs</h1><p>Manage and monitor printing production.</p></div>
      <div className="pj-head-actions">{manager && !preview && <Button variant="secondary" onClick={() => setSetupOpen(true)}>Equipment setup</Button>}
        <Link className="btn btn-primary" to={productionPath}><Plus size={18} /> New Print Job</Link></div></div>
    {preview && <div className="pj-preview-note" role="status">DESIGN PREVIEW · Sample jobs only. No production changes will be saved.</div>}
    <div className="pj-summary" aria-label="Production summary">
      {([
        ['queued', 'QUEUED', Printer, () => chooseStatus('queued')],
        ['in_production', 'IN PRODUCTION', ClipboardList, () => chooseStatus('in_production')],
        ['ready_for_pickup', 'READY FOR PICKUP', CalendarClock, () => chooseStatus('ready_for_pickup')],
        ['overdue', 'OVERDUE', CircleAlert, () => { patchParams({ status: null }); setOverdueOnly(true); setPage(0) }],
      ] as const).map(([key, label, Icon, action]) =>
        <button key={key} className={`pj-summary-card ${key === 'overdue'
          ? overdueOnly ? 'active' : '' : status === key && !overdueOnly ? 'active' : ''}`}
          onClick={action} type="button" aria-pressed={key === 'overdue' ? overdueOnly : status === key && !overdueOnly}>
          <span><Icon size={18} aria-hidden="true" />{label}</span><strong>{summary[key]}</strong></button>)}
    </div>
    <section className="pj-panel" aria-label="Production queue">
      <div className="pj-toolbar">
        <label className="pj-search"><Search size={18} aria-hidden="true" /><span className="sr-only">Search print jobs</span>
          <input type="search" value={search} onChange={event => { setSearch(event.target.value); setPage(0) }}
            placeholder="Job, order, customer, service" /></label>
        <label className="pj-select"><span className="sr-only">Production status</span><select value={status}
          onChange={event => chooseStatus(event.target.value)}><option value="all">All statuses</option>
          {statusOptions.map(value => <option key={value} value={value}>{statusLabel[value]}</option>)}</select><ChevronDown size={15} /></label>
        <label className="pj-select"><span className="sr-only">Priority</span><select value={priority} onChange={event => { setPriority(event.target.value); setPage(0) }}>
          <option value="">Any priority</option><option value="normal">Normal</option><option value="rush">Rush</option></select><ChevronDown size={15} /></label>
        <label className="pj-select"><span className="sr-only">Assigned employee</span><select value={assigned} onChange={event => { setAssigned(event.target.value); setPage(0) }}>
          <option value="">Any employee</option><option value="unassigned">Unassigned</option>
          {staff.map(person => <option key={person.id} value={person.id}>{person.name}</option>)}</select><ChevronDown size={15} /></label>
        <label className="pj-select"><span className="sr-only">Printing service</span><select value={service} onChange={event => { setService(event.target.value); setPage(0) }}>
          <option value="">Any service</option>{services.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select><ChevronDown size={15} /></label>
        <label className="pj-select"><span className="sr-only">Equipment</span><select value={equipmentId} onChange={event => { setEquipmentId(event.target.value); setPage(0) }}>
          <option value="">Any equipment</option>{equipment.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select><ChevronDown size={15} /></label>
        <label className="pj-select"><span className="sr-only">Due date period</span><select value={period} onChange={event => { setPeriod(event.target.value); setPage(0) }}>
          <option value="">Any due date</option><option value="today">Today</option><option value="yesterday">Yesterday</option>
          <option value="week">This week</option><option value="month">This month</option><option value="custom">Custom range</option></select><ChevronDown size={15} /></label>
        <label className="pj-select"><span className="sr-only">Sort jobs</span><select value={sort} onChange={event => { setSort(event.target.value); setPage(0) }}>
          <option value="queue">Operational queue</option><option value="due">Due date</option>
          <option value="created">Date created</option><option value="priority">Priority</option>
          <option value="updated">Recently updated</option></select><ChevronDown size={15} /></label>
        <label className="pj-overdue-filter"><input type="checkbox" checked={overdueOnly} onChange={event => { setOverdueOnly(event.target.checked); setPage(0) }} /> Overdue only</label>
        <button type="button" className="pj-reset" onClick={reset}>Reset filters</button>
        {period === 'custom' && <div className="pj-custom-range">
          <label>From<input type="date" value={customFrom} onChange={event => { setCustomFrom(event.target.value); setPage(0) }} /></label>
          <label>To<input type="date" min={customFrom} value={customTo} onChange={event => { setCustomTo(event.target.value); setPage(0) }} /></label>
          {(!customFrom || !customTo) && <span>Select both dates to apply the range.</span>}</div>}
      </div>
      <div className="pj-tabs" role="tablist" aria-label="Production status">
        {tabs.map(tab => <button key={tab.value} type="button" role="tab"
          aria-selected={status === tab.value && !overdueOnly}
          className={status === tab.value && !overdueOnly ? 'active' : ''}
          onClick={() => chooseStatus(tab.value)}>{tab.label}<span>{summary[tab.count]}</span></button>)}
      </div>
      {error ? <ErrorState message={error} action={<Button variant="secondary" onClick={() => setRefresh(value => value + 1)}>Retry</Button>} />
        : loading ? <LoadingState label="Loading production queue…" />
          : result.jobs.length ? <><div className="pj-table-wrap"><table className="pj-table"><thead><tr>
            <th>Job ID</th><th>Customer / Service</th><th>Specifications</th><th>Quantity</th>
            <th>Assigned</th><th>Due date</th><th>Priority</th><th>Status</th><th>Action</th>
          </tr></thead><tbody>{result.jobs.map(job => <tr key={job.id}>
            <td data-label="Job ID"><strong>{job.reference}</strong><span className="pj-mobile-sub">{job.order_reference}</span></td>
            <td data-label="Customer / Service"><strong>{job.customer_name || 'Walk-in'}</strong><span>{job.service_name}</span>
              <button className="pj-order-ref" type="button" onClick={() => patchParams({ job: job.id, view: 'order' })}>{job.order_reference}</button></td>
            <td data-label="Specifications" className="pj-spec-cell" title={summarizeSpecifications(job)}>{summarizeSpecifications(job)}</td>
            <td data-label="Quantity">{job.quantity} {job.quantity === 1 ? 'item' : 'items'}</td>
            <td data-label="Assigned">{job.assigned_name || 'Unassigned'}</td>
            <td data-label="Due date"><span className={job.overdue ? 'pj-overdue-text' : ''}>{formatDue(job.requested_for)}</span>
              {job.overdue && <span className="pj-overdue-tag">Overdue</span>}</td>
            <td data-label="Priority"><span className={`pj-priority ${job.priority}`}>{job.priority === 'rush' ? 'Rush' : 'Normal'}</span></td>
            <td data-label="Status"><span className={`pj-status status-${job.status}`}>{statusLabel[job.status]}</span></td>
            <td data-label="Action"><Button variant="secondary" onClick={() => openJob(job)}>View Details</Button></td>
          </tr>)}</tbody></table></div><div className="pj-pagination">
            <span>Showing {page * 25 + 1}–{Math.min((page + 1) * 25, result.total)} of {result.total}</span>
            <div><Button variant="secondary" disabled={page === 0} onClick={() => setPage(value => value - 1)}>Previous</Button>
              <span>Page {page + 1}</span><Button variant="secondary" disabled={(page + 1) * 25 >= result.total}
                onClick={() => setPage(value => value + 1)}>Next</Button></div></div></>
            : <div className="pj-empty"><Printer size={27} aria-hidden="true" /><h2>{summary.all === 0 && !search && !priority && !period ? 'No print jobs yet' : 'No matching print jobs'}</h2>
              <p>{summary.all === 0 && !search && !priority && !period
                ? 'New confirmed printing orders will appear here.'
                : 'Try another search or reset the production filters.'}</p>
              {summary.all === 0 && !search && !priority && !period
                ? <Link className="btn btn-primary" to={productionPath}>Create Print Job</Link>
                : <Button variant="secondary" onClick={reset}>Reset filters</Button>}</div>}
    </section>
    <PrintJobDrawer open={!!selectedId} jobId={selectedId} preview={preview} manager={manager}
      userId={userId} staff={staff} equipment={equipment} orderView={orderView}
      onOpenChange={open => { if (!open) patchParams({ job: null, view: null }) }}
      onOrderView={open => patchParams({ view: open ? 'order' : null })}
      onChanged={() => setRefresh(value => value + 1)} />
    {manager && !preview && <EquipmentDialog open={setupOpen} onOpenChange={setSetupOpen}
      equipment={equipment} onSaved={reloadOptions} />}
  </div>
}

function LivePrintJobsPage() {
  const { role, session } = useAuth()
  return <PrintJobsWorkspace preview={false} manager={role === 'manager'} userId={session?.user.id} />
}

export function PrintJobsPage({ mode }: { mode: 'live' | 'preview' }) {
  return mode === 'preview' ? <PrintJobsWorkspace preview manager={false} />
    : <LivePrintJobsPage />
}
