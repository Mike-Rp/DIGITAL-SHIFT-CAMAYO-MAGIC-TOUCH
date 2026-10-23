import * as Dialog from '@radix-ui/react-dialog'
import { ClipboardList, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '../../components/ui/Button'
import { ErrorState, LoadingState } from '../../components/ui/States'
import { listAdjustments, reviewAdjustment, type AdjustmentRequest, type MaterialDetails } from './inventoryApi'
import type { StockAction } from './InventoryDialogs'
import { movementNames, stockDate, stockNumber, stockStatusLabel } from './inventoryUtils'

export function InventoryDrawer({ open, onOpenChange, details, loading, error, manager, preview,
  onEdit, onStock, onRule, onRefresh }: {
  open: boolean; onOpenChange: (value: boolean) => void; details: MaterialDetails | null
  loading: boolean; error: string; manager: boolean; preview: boolean
  onEdit: () => void; onStock: (action: StockAction) => void; onRule: () => void
  onRefresh: () => Promise<void>
}) {
  const material = details?.material
  const [requests, setRequests] = useState<AdjustmentRequest[]>([])
  const [requestError, setRequestError] = useState('')
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({})
  const [reviewing, setReviewing] = useState('')
  useEffect(() => {
    if (!open || !material || preview) { setRequests([]); return }
    let cancelled = false
    listAdjustments(material.id).then(value => { if (!cancelled) setRequests(value) })
      .catch(cause => { if (!cancelled) setRequestError(cause instanceof Error ? cause.message
        : 'Adjustment requests could not load.') })
    return () => { cancelled = true }
  }, [open, material?.id, preview]) // eslint-disable-line react-hooks/exhaustive-deps
  async function review(id: string, decision: 'approved' | 'rejected') {
    if (!material || reviewing) return
    setReviewing(id); setRequestError('')
    try { await reviewAdjustment(id, decision, reviewNotes[id] ?? '')
      setRequests(await listAdjustments(material.id)); await onRefresh()
      setReviewNotes(previous => ({ ...previous, [id]: '' })) }
    catch (cause) { setRequestError(cause instanceof Error ? cause.message : 'Review could not be saved.') }
    finally { setReviewing('') }
  }
  return <Dialog.Root open={open} onOpenChange={onOpenChange}><Dialog.Portal>
    <Dialog.Overlay className="inv-overlay" />
    <Dialog.Content className="inv-drawer" aria-describedby="inv-drawer-description">
      <div className="inv-dialog-head"><div><Dialog.Title>{material?.name ?? 'Material details'}</Dialog.Title>
        <Dialog.Description id="inv-drawer-description">
          {material?.code ?? 'Stock information and activity'}</Dialog.Description></div>
        <Dialog.Close className="icon-button" aria-label="Close material details"><X size={19} /></Dialog.Close></div>
      <div className="inv-drawer-body">
        {loading && <LoadingState label="Loading material details…" />}
        {error && <ErrorState message={error} />}
        {material && details && <>
          <div className="inv-detail-top"><span className={`inv-badge ${material.stock_status}`}>
            {stockStatusLabel(material.stock_status)}</span>
            {!material.active && <span className="inv-badge inactive">Inactive</span>}</div>
          <section className="inv-drawer-section"><h3>Material information</h3>
            <div className="inv-detail-grid">
              <Detail label="Category" value={material.category_name || 'Uncategorized'} />
              <Detail label="Specification" value={material.specification || '—'} />
              <Detail label="Base unit" value={material.unit} />
              <Detail label="Reorder threshold" value={`${stockNumber(material.reorder_threshold)} ${material.unit}`} />
              <Detail label="Preferred supplier" value={material.supplier_name || 'Not set'} />
              {material.width_ft !== null && <Detail label="Roll width" value={`${stockNumber(material.width_ft)} ft`} />}
              {manager && material.unit_cost !== null && <Detail label="Unit cost" value={`₱${stockNumber(material.unit_cost)}`} />}
            </div>
            {material.description && <p className="inv-description">{material.description}</p>}
            {material.notes && <p className="inv-description">Notes: {material.notes}</p>}
          </section>
          <section className="inv-drawer-section"><h3>Stock summary</h3>
            <div className="inv-balance-grid">
              <Balance label="On hand" value={material.on_hand} unit={material.unit} />
              <Balance label="Reserved" value={material.reserved} unit={material.unit} />
              <Balance label="Available" value={material.available} unit={material.unit} />
            </div>
            <p className="inv-hint">Available = on hand − reserved. Reservations do not reduce physical stock.</p>
          </section>
          <section className="inv-drawer-section"><h3>Stock actions</h3>
            <div className="inv-drawer-actions">
              <Button variant="secondary" disabled={preview || !material.active} onClick={() => onStock('receive')}>Receive Stock</Button>
              <Button variant="secondary" disabled={preview || !material.active} onClick={() => onStock('waste')}>Record Wastage</Button>
              {!manager && <Button variant="secondary" disabled={preview || !material.active}
                onClick={() => onStock('request_adjust')}>Request Adjustment</Button>}
              {manager && <><Button variant="secondary" disabled={preview || !material.active} onClick={() => onStock('adjust')}>Adjust Stock</Button>
                <Button variant="secondary" disabled={preview} onClick={onEdit}>Edit Material</Button>
                <Button variant="secondary" disabled={preview || !material.active || material.on_hand !== 0}
                  onClick={() => onStock('opening')}>Opening Balance</Button></>}
            </div>
          </section>
          <section className="inv-drawer-section"><h3>Count adjustment requests</h3>
            {requestError && <p className="inv-error" role="alert">{requestError}</p>}
            {requests.length ? <div className="inv-detail-list">{requests.map(request => <div key={request.id}>
              <strong>{stockNumber(request.expected_on_hand)} → {stockNumber(request.counted_on_hand)} {material.unit}
                {' · '}{request.status}</strong>
              <span>{request.reason} · {request.requested_name} · {stockDate(request.created_at)}</span>
              {request.review_note && <span>Review: {request.review_note}</span>}
              {manager && request.status === 'pending' && !preview && <div className="inv-review">
                <label className="inv-field">Review note (optional)<input value={reviewNotes[request.id] ?? ''}
                  onChange={event => setReviewNotes(previous => ({ ...previous,
                    [request.id]: event.target.value }))} maxLength={1000} /></label>
                <div><Button variant="secondary" disabled={!!reviewing}
                  onClick={() => void review(request.id, 'rejected')}>Reject</Button>
                  <Button disabled={!!reviewing} onClick={() => void review(request.id, 'approved')}>
                    {reviewing === request.id ? 'Reviewing…' : 'Approve Adjustment'}</Button></div>
              </div>}
            </div>)}</div> : <p className="inv-muted">No count requests for this material.</p>}
          </section>
          <section className="inv-drawer-section"><div className="inv-section-head"><h3>Service material rules</h3>
            {manager && <button type="button" className="inv-text-button" disabled={preview} onClick={onRule}>Configure Rule</button>}</div>
            {details.requirements.length ? <div className="inv-detail-list">{details.requirements.map(rule =>
              <div key={rule.id}><strong>{rule.service_name} · {rule.variant_name}</strong>
                <span>{rule.formula_kind === 'roll_length' ? 'Roll length by artwork dimensions'
                  : `${stockNumber(rule.per_item)} ${material.unit}/item + ${stockNumber(rule.per_sq_ft)} ${material.unit}/sq ft`}
                  {' · '}{stockNumber(rule.waste_percent)}% estimated waste</span></div>)}</div>
              : <p className="inv-muted">No service rule is configured for this material.</p>}</section>
          <section className="inv-drawer-section"><h3>Related print jobs</h3>
            {details.jobs.length ? <div className="inv-detail-list">{details.jobs.map(job =>
              <div key={job.id}><Link className="inv-text-button" to={preview ? '/preview/print-jobs?job=' + job.id
                : '/print-jobs?job=' + job.id}>{job.reference}</Link>
                <span>{job.order_reference} · {stockNumber(job.reserved)} {material.unit} reserved</span></div>)}</div>
              : <p className="inv-muted">No active jobs reserve this material.</p>}
            <p className="inv-hint">Record actual production consumption and waste in the linked Print Job.</p>
          </section>
          <section className="inv-drawer-section"><h3>Movement history</h3>
            {details.movements.length ? <div className="inv-detail-list">{details.movements.map(movement =>
              <div key={movement.id}><strong>{movementNames[movement.movement] ?? movement.movement}
                {' · '}{stockNumber(movement.quantity)} {material.unit}</strong>
                <span>{movement.reference || 'No reference'} · {movement.actor_name || 'Employee'}</span>
                <span>{stockDate(movement.created_at)}{movement.reason ? ` · ${movement.reason}` : ''}</span>
                {movement.job_reference && <Link className="inv-text-button" to={preview
                  ? '/preview/print-jobs?job=' + movement.job_id : '/print-jobs?job=' + movement.job_id}>
                  <ClipboardList size={15} /> {movement.job_reference}</Link>}</div>)}</div>
              : <p className="inv-muted">No stock movements yet.</p>}
          </section>
        </>}
      </div>
    </Dialog.Content>
  </Dialog.Portal></Dialog.Root>
}
function Detail({ label, value }: { label: string; value: string }) {
  return <div className="inv-detail"><span>{label}</span><strong>{value}</strong></div>
}
function Balance({ label, value, unit }: { label: string; value: number; unit: string }) {
  return <div><span>{label}</span><strong>{stockNumber(value)}</strong><small>{unit}</small></div>
}
