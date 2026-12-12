import * as Dialog from '@radix-ui/react-dialog'
import { ExternalLink, X } from 'lucide-react'
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '../../components/ui/Button'
import { addOrderPayment, loadOrderFollowup, rejectBankPayment, signedPrivateUrl, uploadPrivateFile, verifyBankPayment,
  type SavedJob, type SavedOrder, type SavedPayment } from './posApi'
import type { PaymentInput } from './posTypes'

const peso = (value: number) => new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' }).format(value)
const todayLocal = () => { const date = new Date(); return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}` }
export function PosFollowupDialog({ open, onOpenChange, manager, userId, onLoadDraft }: {
  open: boolean; onOpenChange: (value: boolean) => void; manager: boolean; userId: string
  onLoadDraft: (order: SavedOrder) => Promise<void>
}) {
  const [orders, setOrders] = useState<SavedOrder[]>([])
  const [payments, setPayments] = useState<SavedPayment[]>([])
  const [jobs, setJobs] = useState<SavedJob[]>([])
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [selectedOrder, setSelectedOrder] = useState('')
  const [method, setMethod] = useState<'cash' | 'bank_transfer'>('cash')
  const [amount, setAmount] = useState('')
  const [received, setReceived] = useState('')
  const [reference, setReference] = useState('')
  const [proof, setProof] = useState<File | undefined>()
  const [verified, setVerified] = useState<Record<string, boolean>>({})
  const [rejectReason, setRejectReason] = useState<Record<string, string>>({})
  const [proofUrls, setProofUrls] = useState<Record<string, string>>({})
  const reload = useCallback(async () => {
    setLoading(true); setError('')
    try { const data = await loadOrderFollowup(); setOrders(data.orders); setPayments(data.payments); setJobs(data.jobs) }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not load orders.') }
    finally { setLoading(false) }
  }, [])
  useEffect(() => { if (open) void reload() }, [open, reload])
  async function run(key: string, task: () => Promise<void>, message: string) {
    setBusy(key); setError(''); setNotice('')
    try { await task(); setNotice(message); await reload() }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Operation failed.') }
    finally { setBusy('') }
  }
  async function addPayment(event: FormEvent) {
    event.preventDefault()
    const order = orders.find(o => o.id === selectedOrder)
    const value = Number(amount)
    if (!order || !Number.isFinite(value) || value <= 0 || value > order.total - order.confirmed_paid) {
      setError('Choose an order and enter a payment within its remaining balance.'); return
    }
    if (method === 'cash' && Number(received) < value) { setError('Cash received is less than the payment amount.'); return }
    if (method === 'bank_transfer' && !reference.trim()) { setError('Transfer reference is required.'); return }
    await run('add', async () => {
      let payment: Exclude<PaymentInput, null> = method === 'cash'
        ? { method: 'cash', amount: value, received: Number(received) }
        : { method: 'bank_transfer', amount: value, reference: reference.trim(), payment_date: todayLocal() }
      if (method === 'bank_transfer' && proof) payment = { ...payment, proof_path: await uploadPrivateFile('digitalshift-payment-proofs', userId, proof) }
      await addOrderPayment(selectedOrder, payment)
      setAmount(''); setReceived(''); setReference(''); setProof(undefined)
    }, method === 'cash' ? 'Cash payment recorded.' : 'Bank transfer recorded as pending verification.')
  }
  return <Dialog.Root open={open} onOpenChange={onOpenChange}><Dialog.Portal>
    <Dialog.Overlay className="pos-dialog-overlay" /><Dialog.Content className="pos-dialog pos-followup-dialog" aria-describedby="pos-followup-description">
      <div className="pos-dialog-head"><div><Dialog.Title>Orders & production</Dialog.Title><Dialog.Description id="pos-followup-description">Record payments, verify transfers, and move print jobs through production.</Dialog.Description></div>
        <Dialog.Close className="icon-button" aria-label="Close orders and production"><X size={19} /></Dialog.Close></div>
      <div className="pos-followup-body">
        {loading && <p className="pos-help">Loading latest records…</p>}
        {error && <p className="pos-inline-error" role="alert">{error}</p>}
        {notice && <p className="pos-followup-notice" role="status">{notice}</p>}
        <section><h3>Recent orders</h3>{orders.length ? <div className="pos-followup-list">{orders.map(order =>
          <div className="pos-followup-row" key={order.id}><div><strong>{order.reference}</strong><small>{order.customer_name || 'Walk-in'} · {order.superseded_by ? 'submitted draft' : order.status.replace('_', ' ')}</small></div>
            <div><strong>{peso(order.total)}</strong><small>Balance {peso(order.total - order.confirmed_paid)}</small></div>
            {order.status === 'draft' && !order.superseded_by && order.created_by === userId && <Button variant="secondary" disabled={!!busy} onClick={() => void run(`draft-${order.id}`, async () => { await onLoadDraft(order); onOpenChange(false) }, 'Draft loaded into the current order.')}>Resume</Button>}</div>)}</div> : <p className="pos-help">No orders have been recorded.</p>}</section>
        <section><h3>Record another payment</h3><form className="pos-followup-form" onSubmit={event => void addPayment(event)}>
          <label className="pos-field">Order<select value={selectedOrder} onChange={event => setSelectedOrder(event.target.value)} required><option value="">Choose order</option>
            {orders.filter(o => o.status !== 'draft' && o.confirmed_paid < o.total).map(o => <option key={o.id} value={o.id}>{o.reference} · balance {peso(o.total - o.confirmed_paid)}</option>)}</select></label>
          <div className="pos-two-fields"><label className="pos-field">Method<select value={method} onChange={event => setMethod(event.target.value as typeof method)}><option value="cash">Cash</option><option value="bank_transfer">Bank transfer</option></select></label>
            <label className="pos-field">Amount<input type="number" min="0.01" step="0.01" value={amount} onChange={event => setAmount(event.target.value)} required /></label></div>
          {method === 'cash' ? <label className="pos-field">Cash received<input type="number" min="0" step="0.01" value={received} onChange={event => setReceived(event.target.value)} required /></label>
            : <><label className="pos-field">Transfer reference<input value={reference} onChange={event => setReference(event.target.value)} required /></label>
              <label className="pos-field">Proof (optional)<input type="file" accept="image/*,.pdf" onChange={event => setProof(event.target.files?.[0])} /></label></>}
          <Button type="submit" disabled={!!busy || !selectedOrder}>{busy === 'add' ? 'Saving…' : 'Record payment'}</Button></form></section>
        <section><h3>Pending bank transfers</h3>{payments.length ? <div className="pos-followup-list">{payments.map(payment => {
          const order = orders.find(o => o.id === payment.order_id)
          return <div className="pos-followup-payment" key={payment.id}><div className="pos-followup-row"><div><strong>{order?.reference ?? payment.order_id}</strong><small>Reference: {payment.transfer_reference} · {payment.payment_date}</small></div><strong>{peso(payment.amount)}</strong></div>
            {payment.proof_path && <div className="pos-followup-controls">{proofUrls[payment.id] ? <a href={proofUrls[payment.id]} target="_blank" rel="noopener noreferrer">Open signed proof <ExternalLink size={14} /></a>
              : <button type="button" onClick={() => void run(`proof-${payment.id}`, async () => { const url = await signedPrivateUrl('digitalshift-payment-proofs', payment.proof_path!); setProofUrls(v => ({ ...v, [payment.id]: url })) }, 'Signed proof link is ready for 60 seconds.')}>Get signed proof link</button>}</div>}
            {manager && <div className="pos-followup-controls"><label className="pos-confirm"><input type="checkbox" checked={!!verified[payment.id]} onChange={event => setVerified(v => ({ ...v, [payment.id]: event.target.checked }))} /> I verified this transfer through the shop’s bank records.</label>
              <Button disabled={!verified[payment.id] || !!busy} onClick={() => void run(`verify-${payment.id}`, () => verifyBankPayment(payment.id), 'Bank payment verified.')}>Verify</Button>
              <input className="pos-reject-input" aria-label="Rejection reason" placeholder="Reason to reject" value={rejectReason[payment.id] ?? ''} onChange={event => setRejectReason(v => ({ ...v, [payment.id]: event.target.value }))} />
              <Button variant="secondary" disabled={!rejectReason[payment.id]?.trim() || !!busy} onClick={() => void run(`reject-${payment.id}`, () => rejectBankPayment(payment.id, rejectReason[payment.id]), 'Bank payment rejected.')}>Reject</Button></div>}
          </div>
        })}</div> : <p className="pos-help">No transfers are awaiting verification.</p>}</section>
        <section><h3>Active print jobs</h3>{jobs.length ? <div className="pos-followup-list">{jobs.map(job => {
          const order = orders.find(o => o.id === job.order_id)
          return <div className="pos-followup-row" key={job.id}><div><strong>{order?.reference ?? job.order_id}</strong><small>{job.status.replaceAll('_', ' ')}</small></div>
            <Link className="btn btn-secondary" to={`/print-jobs?job=${job.id}`} onClick={() => onOpenChange(false)}>View production</Link></div>
        })}</div> : <p className="pos-help">No active print jobs.</p>}</section>
      </div>
    </Dialog.Content></Dialog.Portal></Dialog.Root>
}
