import * as Dialog from '@radix-ui/react-dialog'
import { ArrowLeft, Download, ExternalLink, FileUp, X } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { Button } from '../../components/ui/Button'
import { attachJobArtwork, artworkSignedUrl, getPrintJobDetails, managePrintJob,
  type Equipment, type JobDetails, type StaffOption } from './printJobsApi'
import { previewDetails, previewJobs } from './printJobsPreview'
import { formatDue, isOverdue, statusLabel, summarizeSpecifications } from './printJobsUtils'

const money = (value: number) => new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' }).format(value)
const dateTime = (value: string | null) => value ? formatDue(value) : 'Not recorded'
const actionNames: Record<string, string> = {
  start: 'Start Production', finish_production: 'Finish Production', pass_quality: 'Pass Quality Check',
  fail_quality: 'Failed · Request Reprint', release: 'Release Order', hold: 'Put On Hold',
  resume: 'Resume Job', request_revision: 'Request Revision', cancel: 'Cancel Job',
  approve_artwork: 'Confirm Artwork Approval',
}
const reasonActions = new Set(['hold', 'request_revision', 'cancel', 'fail_quality'])
const confirmationActions = new Set(['cancel', 'fail_quality', 'release'])
function nextActions(details: JobDetails) {
  const state = details.job.status
  const actions: string[] = []
  if (state === 'awaiting_approval') actions.push('approve_artwork', 'request_revision')
  if (state === 'queued') actions.push('start', 'request_revision')
  if (state === 'in_production') actions.push('finish_production')
  if (state === 'quality_check') actions.push('pass_quality', 'fail_quality')
  if (state === 'ready_for_pickup') actions.push('release')
  if (state === 'on_hold') actions.push('resume', 'request_revision')
  if (!['on_hold', 'released', 'cancelled', 'completed'].includes(state)) actions.push('hold')
  if (!['released', 'cancelled', 'completed'].includes(state)) actions.push('cancel')
  return actions
}
function Detail({ title, value }: { title: string; value: string | number | null | undefined }) {
  return <div className="pj-detail"><span>{title}</span><strong>{value || '—'}</strong></div>
}
function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className="pj-drawer-section"><h3>{title}</h3>{children}</section>
}

export function PrintJobDrawer({ open, jobId, preview, manager, userId, staff, equipment,
  orderView, onOpenChange, onOrderView, onChanged }: {
  open: boolean; jobId: string; preview: boolean; manager: boolean; userId?: string
  staff: StaffOption[]; equipment: Equipment[]; orderView: boolean
  onOpenChange: (open: boolean) => void; onOrderView: (open: boolean) => void; onChanged: () => void
}) {
  const [details, setDetails] = useState<JobDetails | null>(null)
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [action, setAction] = useState('')
  const [reason, setReason] = useState('')
  const [confirmed, setConfirmed] = useState(false)
  const [recipient, setRecipient] = useState('')
  const [releaseNotes, setReleaseNotes] = useState('')
  const [notes, setNotes] = useState('')
  const [editingNotes, setEditingNotes] = useState(false)
  const [file, setFile] = useState<File | null>(null)
  const [artworkLink, setArtworkLink] = useState<{ path: string; url: string } | null>(null)
  const [usage, setUsage] = useState<Record<string, { consumed: string; waste: string }>>({})

  useEffect(() => {
    if (!open || !jobId) return
    let active = true
    setDetails(null); setError(''); setNotice(''); setLoading(true); setAction(''); setArtworkLink(null)
    const request = preview ? Promise.resolve(previewJobs.find(job => job.id === jobId))
      .then(row => { if (!row) throw new Error('Preview job not found.'); return previewDetails(row) })
      : getPrintJobDetails(jobId)
    void request.then(value => { if (active) { setDetails(value); setNotes(value.job.notes ?? '') } })
      .catch(reason => { if (active) setError(reason instanceof Error ? reason.message : 'Could not load job details.') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [open, jobId, preview])

  async function mutate(next: string, data: Record<string, unknown> = {}) {
    if (preview || busy) return
    setBusy(true); setError(''); setNotice('')
    try {
      const value = await managePrintJob(jobId, next, data)
      setDetails(value); setNotes(value.job.notes ?? ''); setAction(''); setReason(''); setConfirmed(false)
      setNotice(`${actionNames[next] ?? 'Job update'} saved.`); onChanged()
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'The update could not be saved.') }
    finally { setBusy(false) }
  }
  async function upload(event: FormEvent) {
    event.preventDefault()
    if (!file || !userId || preview || busy) return
    setBusy(true); setError(''); setNotice('')
    try { const value = await attachJobArtwork(jobId, userId, file)
      setDetails(value); setFile(null); setArtworkLink(null); setNotice('Artwork saved privately.'); onChanged() }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Artwork upload failed.') }
    finally { setBusy(false) }
  }
  async function openArtwork(path: string) {
    setBusy(true); setError('')
    try { const url = await artworkSignedUrl(path); setArtworkLink({ path, url }) }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not open artwork.') }
    finally { setBusy(false) }
  }
  function begin(next: string) { setAction(next); setReason(''); setConfirmed(false); setRecipient(''); setReleaseNotes('') }
  function submitAction(event: FormEvent) {
    event.preventDefault()
    if (!action || (reasonActions.has(action) && reason.trim().length < 3) ||
      (action === 'approve_artwork' && !confirmed)) return
    const data: Record<string, unknown> = {}
    if (reasonActions.has(action)) data.reason = reason.trim()
    if (action === 'approve_artwork') data.customer_confirmed = true
    if (action === 'release') { data.recipient_name = recipient.trim(); data.notes = releaseNotes.trim() }
    if (action === 'finish_production') data.usage = details?.materials
      .filter(material => material.estimated > 0)
      .map(material => ({ material_id: material.id,
        consumed: Number(usage[material.id]?.consumed), waste: Number(usage[material.id]?.waste) })) ?? []
    void mutate(action, data)
  }
  const job = details?.job
  const canAct = !!job && (manager || !job.assigned_to || job.assigned_to === userId)
  const order = details?.order
  const item = details?.item
  const balance = order ? Math.max(0, order.total - order.confirmed_paid) : 0
  const mandatoryUsage = details?.materials.filter(material => material.estimated > 0) ?? []
  const usageReady = mandatoryUsage.every(material => usage[material.id]?.consumed !== undefined
    && usage[material.id]?.waste !== undefined && Number.isFinite(Number(usage[material.id].consumed))
    && Number.isFinite(Number(usage[material.id].waste)) && Number(usage[material.id].consumed) >= 0
    && Number(usage[material.id].waste) >= 0)

  return <Dialog.Root open={open} onOpenChange={onOpenChange}><Dialog.Portal>
    <Dialog.Overlay className="pj-overlay" />
    <Dialog.Content className="pj-drawer" aria-describedby="pj-drawer-description">
      <div className="pj-drawer-header"><div><Dialog.Title>{orderView ? 'Related order' : job?.reference ?? 'Print Job'}</Dialog.Title>
        <Dialog.Description id="pj-drawer-description">{orderView ? 'Order and payment overview' : 'Production details and history'}</Dialog.Description></div>
        <Dialog.Close className="icon-button" aria-label="Close job details"><X size={20} /></Dialog.Close></div>
      <div className="pj-drawer-body">
        {loading && <p className="pj-muted">Loading job details…</p>}
        {error && <p className="pj-error" role="alert">{error}</p>}
        {notice && <p className="pj-notice" role="status">{notice}</p>}
        {preview && <p className="pj-preview-note">DESIGN PREVIEW · Actions are disabled.</p>}
        {details && job && order && item && (orderView ? <>
          <button className="pj-text-button" type="button" onClick={() => onOrderView(false)}><ArrowLeft size={17} /> Back to job</button>
          <Section title="Order overview"><div className="pj-detail-grid">
            <Detail title="Order reference" value={order.reference} /><Detail title="Customer" value={order.customer_name || 'Walk-in'} />
            <Detail title="Contact" value={order.customer_phone} /><Detail title="Email" value={order.customer_email} />
            <Detail title="Payment status" value={order.payment_status.replaceAll('_', ' ')} />
            <Detail title="Order total" value={money(order.total)} /><Detail title="Confirmed paid" value={money(order.confirmed_paid)} />
            <Detail title="Remaining balance" value={money(balance)} /></div>
            <p className="pj-muted">Record or verify additional payments in Point of Sale → Orders & production.</p></Section>
          <a className="btn btn-secondary" href={preview ? '/preview/pos' : '/pos'}>Open Point of Sale <ExternalLink size={16} /></a>
        </> : <>
          <div className="pj-drawer-topline"><span className={`pj-status status-${job.status}`}>{statusLabel[job.status]}</span>
            <span className={`pj-priority ${job.priority}`}>{job.priority === 'rush' ? 'Rush' : 'Normal'}</span>
            {isOverdue(job.status, job.requested_for) && <span className="pj-overdue-tag">Overdue</span>}</div>
          <Section title="Job overview"><div className="pj-detail-grid">
            <Detail title="Job ID" value={job.reference} />
            <div className="pj-detail"><span>Order reference</span><button className="pj-order-ref" type="button" onClick={() => onOrderView(true)}>{order.reference}</button></div>
            <Detail title="Customer" value={order.customer_name || 'Walk-in'} /><Detail title="Contact" value={order.customer_phone} />
            <Detail title="Service" value={item.service_name} /><Detail title="Quantity" value={`${item.quantity} ${item.quantity === 1 ? 'item' : 'items'}`} />
            <Detail title="Specifications" value={summarizeSpecifications(item)} />
            <Detail title="Due" value={dateTime(job.requested_for)} />
            <Detail title="Assigned employee" value={details.assigned_name || 'Unassigned'} />
            <Detail title="Equipment" value={details.equipment_name || 'Unassigned'} />
            <Detail title="Production" value={statusLabel[job.status]} />
            <Detail title="Payment" value={order.payment_status.replaceAll('_', ' ')} />
            {job.released_at && <><Detail title="Released at" value={dateTime(job.released_at)} />
              <Detail title="Released by" value={details.released_name} />
              <Detail title="Recipient" value={job.recipient_name} />
              <Detail title="Release notes" value={job.release_notes} /></>}
          </div>{balance > 0 && <p className="pj-inline-warning">Confirmed balance due: {money(balance)}. Payment must be confirmed before release.</p>}
          {manager && !preview && !['released', 'cancelled', 'completed'].includes(job.status) && <div className="pj-manager-controls">
            <label className="pj-field">Assigned employee<select value={job.assigned_to ?? ''} disabled={busy}
              onChange={event => void mutate('assign', { employee_id: event.target.value || null })}>
              <option value="">Unassigned</option>{staff.map(person => <option key={person.id} value={person.id}>{person.name}</option>)}</select></label>
            <label className="pj-field">Equipment<select value={job.equipment_id ?? ''} disabled={busy}
              onChange={event => void mutate('equipment', { equipment_id: event.target.value || null })}>
              <option value="">Unassigned</option>{equipment.filter(machine => machine.status === 'operational' || machine.id === job.equipment_id)
                .map(machine => <option key={machine.id} value={machine.id} disabled={machine.status !== 'operational'}>{machine.name}{machine.status !== 'operational' ? ' · unavailable' : ''}</option>)}</select></label>
            <label className="pj-field">Priority<select value={job.priority} disabled={busy}
              onChange={event => void mutate('priority', { priority: event.target.value })}>
              <option value="normal">Normal</option><option value="rush">Rush</option></select></label>
          </div>}</Section>
          <Section title="Artwork / design">
            {details.artworks.length ? <div className="pj-artworks">{details.artworks.map(art => <div className="pj-artwork" key={art.id}>
              <div><strong>{art.file_name}</strong><span>{art.mime_type} · {Math.round(art.file_size / 1024)} KB · {dateTime(art.uploaded_at)}</span>
                <span>Approval: {art.approval_status.replaceAll('_', ' ')}</span></div>
              {!preview && <button type="button" className="pj-text-button" disabled={busy} onClick={() => void openArtwork(art.storage_path)}><Download size={16} /> Secure link</button>}
              {artworkLink?.path === art.storage_path && <a href={artworkLink.url} download={art.file_name} target="_blank" rel="noopener noreferrer">Open signed file (60 seconds)</a>}
              {artworkLink?.path === art.storage_path && art.mime_type.startsWith('image/') &&
                <img className="pj-artwork-preview" src={artworkLink.url} alt={`Preview of ${art.file_name}`} />}
            </div>)}</div> : <p className="pj-muted">{job.artwork_required ? 'Artwork required but not uploaded.' : 'Not required.'}</p>}
            {!preview && canAct && userId && ['awaiting_artwork', 'awaiting_approval', 'needs_revision', 'queued'].includes(job.status) &&
              <form className="pj-upload" onSubmit={event => void upload(event)}><label className="pj-field">Upload artwork
                <input type="file" accept="image/png,image/jpeg,image/webp,application/pdf" onChange={event => setFile(event.target.files?.[0] ?? null)} /></label>
                <Button type="submit" variant="secondary" disabled={!file || busy}><FileUp size={16} /> Upload privately</Button></form>}</Section>
          <Section title="Production instructions"><p className="pj-multiline">{order.instructions || 'No customer instructions.'}</p>
            <p className="pj-multiline">{job.notes || 'No employee instructions.'}</p>
            {!preview && canAct && !['released', 'cancelled', 'completed'].includes(job.status) && (editingNotes
              ? <form className="pj-setup-form" onSubmit={event => { event.preventDefault(); void mutate('notes', { notes }).then(() => setEditingNotes(false)) }}>
                <label className="pj-field">Employee instructions<textarea rows={4} maxLength={5000} value={notes} onChange={event => setNotes(event.target.value)} /></label>
                <div className="pj-form-actions"><Button type="button" variant="secondary" onClick={() => setEditingNotes(false)}>Cancel</Button><Button type="submit" disabled={busy}>Save instructions</Button></div></form>
              : <Button variant="secondary" onClick={() => setEditingNotes(true)}>Edit instructions</Button>)}</Section>
          <Section title="Materials used">{details.materials.length ? <div className="pj-material-list">{details.materials.map(material => <div key={material.id}>
            <strong>{material.name}</strong><span>Estimated {material.estimated} {material.unit} · Reserved {material.reserved} {material.unit}</span>
            <span>Consumed {material.consumed} {material.unit} · Waste {material.waste} {material.unit}</span>
          </div>)}</div> : <p className="pj-muted">No material requirements are configured for this variant. Ask a manager to configure stock rules if the job uses tracked materials.</p>}</Section>
          {details.quality_checks.length > 0 && <Section title="Quality inspections"><div className="pj-material-list">{details.quality_checks.map(check =>
            <div key={check.id}><strong>Cycle {check.production_cycle} · {check.result === 'passed' ? 'Passed' : 'Failed · reprint required'}</strong>
              <span>{dateTime(check.checked_at)}{check.reason ? ` · ${check.reason}` : ''}</span></div>)}</div></Section>}
          <Section title="Production activity">{details.activity.length ? <ol className="pj-activity">{details.activity.map(entry => <li key={entry.id}>
            <strong>{entry.action.replaceAll('_', ' ')}</strong><span>{entry.actor_name} · {dateTime(entry.created_at)}</span>
            {typeof entry.details.reason === 'string' && <p>{entry.details.reason}</p>}
            {typeof entry.details.from === 'string' && typeof entry.details.to === 'string' && <span>{entry.details.from.replaceAll('_', ' ')} → {entry.details.to.replaceAll('_', ' ')}</span>}
          </li>)}</ol> : <p className="pj-muted">No production actions recorded yet.</p>}</Section>
          {!preview && canAct && nextActions(details).length > 0 && <Section title="Next action"><div className="pj-actions">{nextActions(details)
            .filter(next => manager || next !== 'cancel').map(next => <Button key={next} variant={next === 'hold' || next === 'cancel' || next === 'request_revision' || next === 'fail_quality' ? 'secondary' : 'primary'}
              disabled={busy} onClick={() => begin(next)}>{actionNames[next]}</Button>)}</div></Section>}
        </>)}
      </div>
      <Dialog.Root open={!!action} onOpenChange={value => { if (!value) setAction('') }}><Dialog.Portal>
        <Dialog.Overlay className="pj-overlay pj-confirm-overlay" /><Dialog.Content className="pj-confirm" aria-describedby="pj-confirm-description">
          <Dialog.Title>{actionNames[action] ?? 'Confirm action'}</Dialog.Title>
          <Dialog.Description id="pj-confirm-description">This change will be saved to the production history.</Dialog.Description>
          <form className="pj-setup-form" onSubmit={submitAction}>
            {reasonActions.has(action) && <label className="pj-field">Reason<textarea required minLength={3} maxLength={2000} rows={3} value={reason} onChange={event => setReason(event.target.value)} /></label>}
            {action === 'approve_artwork' && <label className="pj-check"><input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} /> I confirmed the latest artwork with the customer.</label>}
            {action === 'release' && <><p className="pj-muted">Confirmed balance: {money(balance)}. Release is blocked until it is fully paid.</p>
              <label className="pj-field">Recipient name (optional)<input maxLength={120} value={recipient} onChange={event => setRecipient(event.target.value)} /></label>
              <label className="pj-field">Release notes (optional)<textarea rows={2} maxLength={2000} value={releaseNotes} onChange={event => setReleaseNotes(event.target.value)} /></label></>}
            {action === 'finish_production' && <><p className="pj-muted">Enter actual material use and waste for this production cycle. This will update stock atomically.</p>
              {mandatoryUsage.map(material => <div className="pj-usage-row" key={material.id}><strong>{material.name} ({material.unit})</strong>
                <label className="pj-field">Consumed<input type="number" min="0" step="0.0001" required value={usage[material.id]?.consumed ?? ''}
                  onChange={event => setUsage(current => ({ ...current, [material.id]: { consumed: event.target.value, waste: current[material.id]?.waste ?? '' } }))} /></label>
                <label className="pj-field">Waste<input type="number" min="0" step="0.0001" required value={usage[material.id]?.waste ?? ''}
                  onChange={event => setUsage(current => ({ ...current, [material.id]: { consumed: current[material.id]?.consumed ?? '', waste: event.target.value } }))} /></label></div>)}
              {!mandatoryUsage.length && <p className="pj-inline-warning">No material rules are configured. No stock will be deducted.</p>}</>}
            {confirmationActions.has(action) && <p className="pj-inline-warning">Review this action before confirming. It will remain in the audit history.</p>}
            <div className="pj-form-actions"><Button type="button" variant="secondary" onClick={() => setAction('')}>Back</Button>
              <Button type="submit" disabled={busy || action === 'release' && balance > 0 || action === 'finish_production' && !usageReady
                || action === 'approve_artwork' && !confirmed}>{busy ? 'Saving…' : `Confirm ${actionNames[action] ?? 'action'}`}</Button></div>
          </form>
        </Dialog.Content></Dialog.Portal></Dialog.Root>
    </Dialog.Content>
  </Dialog.Portal></Dialog.Root>
}
