import * as Dialog from '@radix-ui/react-dialog'
import { ArrowDownUp, Check, ChevronDown, CreditCard, FileImage, Minus, PackageOpen, Plus, Search, ShoppingCart, Trash2, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../auth/useAuth'
import { Button } from '../../components/ui/Button'
import { ErrorState, LoadingState } from '../../components/ui/States'
import { isSupabaseConfigured } from '../../lib/supabase'
import { addCatalogOption, createService, loadCatalog, loadDraftItems, quoteCart, searchCustomers, submitOrder, uploadPrivateFile, type SavedOrder } from './posApi'
import { previewCatalog, previewQuote } from './posPreview'
import { PosFollowupDialog } from './PosFollowupDialog'
import type { CartItem, CatalogService, Customer, CustomerInput, PaymentInput, PosItemInput, PosQuote } from './posTypes'
import './pos.css'

const peso = (value: number) => new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' }).format(value)
const initialCustomer: CustomerInput = { source: 'walk_in' }
const emptyConfig: PosItemInput = { variant_id: '', quantity: 1 }
const twoDigits = (value: number) => String(value).padStart(2, '0')
const localDateOnly = () => { const date = new Date(); return `${date.getFullYear()}-${twoDigits(date.getMonth() + 1)}-${twoDigits(date.getDate())}` }
const localDateTime = (value?: string) => { if (!value) return ''; const date = new Date(value); return Number.isNaN(date.getTime()) ? '' : `${date.getFullYear()}-${twoDigits(date.getMonth() + 1)}-${twoDigits(date.getDate())}T${twoDigits(date.getHours())}:${twoDigits(date.getMinutes())}` }

function itemDescription(item: PosItemInput, service: CatalogService) {
  const variant = service.variants.find(v => v.id === item.variant_id)
  const finish = service.finishings.find(f => f.id === item.finishing_id)
  return [variant?.name, item.width && item.height ? `${item.width} × ${item.height} ${item.dimension_unit}` : null,
    finish?.name, item.specifications?.details].filter(Boolean).join(' · ')
}

function ConfigurationDialog({ service, existing, open, onOpenChange, onSave, preview, manager }: {
  service: CatalogService | null; existing?: CartItem; open: boolean; onOpenChange: (open: boolean) => void
  onSave: (input: PosItemInput, artwork?: File) => Promise<void>; preview: boolean; manager: boolean
}) {
  const [input, setInput] = useState<PosItemInput>(emptyConfig)
  const [artwork, setArtwork] = useState<File | undefined>()
  const [confirmed, setConfirmed] = useState(false)
  const [estimate, setEstimate] = useState<PosQuote | null>(null)
  const [estimateError, setEstimateError] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!open || !service) return
    setInput(existing?.input ?? { variant_id: service.variants[0]?.id ?? '', quantity: 1,
      ...(service.kind === 'area' ? { dimension_unit: 'ft' as const } : {}) })
    setArtwork(existing?.artwork)
    setConfirmed(false)
    setError('')
  }, [open, service, existing])

  useEffect(() => {
    if (!open || !service || !input.variant_id) return
    let active = true
    setEstimate(null)
    const timer = window.setTimeout(() => {
      void Promise.resolve().then(() => preview ? previewQuote([input]) : quoteCart([input], 0))
        .then(value => { if (active) { setEstimate(value); setEstimateError('') } })
        .catch(reason => { if (active) { setEstimate(null); setEstimateError(reason instanceof Error ? reason.message : 'Could not calculate price.') } })
    }, 180)
    return () => { active = false; window.clearTimeout(timer) }
  }, [input, open, preview, service])

  if (!service) return null
  const area = service.kind === 'area' || service.variants.find(v => v.id === input.variant_id)?.rate_unit === 'sq_ft'
  const custom = service.kind === 'custom'
  async function save(event: FormEvent) {
    event.preventDefault()
    if (!estimate) { setError(estimateError || 'Complete the required configuration.'); return }
    if (custom && !confirmed) { setError('Confirm the customization details before adding.'); return }
    setSaving(true); setError('')
    try { await onSave(input, artwork); onOpenChange(false) }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not add service.') }
    finally { setSaving(false) }
  }
  return <Dialog.Root open={open} onOpenChange={onOpenChange}><Dialog.Portal>
    <Dialog.Overlay className="pos-dialog-overlay" />
    <Dialog.Content className="pos-dialog" aria-describedby="pos-config-description">
      <div className="pos-dialog-head"><div><Dialog.Title>{existing ? 'Edit service' : 'Configure service'}</Dialog.Title>
        <Dialog.Description id="pos-config-description">{service.name}</Dialog.Description></div>
        <Dialog.Close className="icon-button" aria-label="Close configuration"><X size={19} /></Dialog.Close></div>
      <form onSubmit={event => void save(event)} className="pos-dialog-body">
        <label className="pos-field">Variant or material<select value={input.variant_id} onChange={event => setInput({ ...input, variant_id: event.target.value })}>
          {service.variants.map(variant => <option key={variant.id} value={variant.id}>{variant.name} · {peso(variant.rate)} / {variant.rate_unit === 'sq_ft' ? 'sq ft' : 'item'}</option>)}
        </select></label>
        <label className="pos-field">Quantity<input type="number" min={service.min_quantity} max={service.max_quantity} step="1" value={input.quantity}
          onChange={event => setInput({ ...input, quantity: Number(event.target.value) })} required /></label>
        {area && <div className="pos-dimensions"><label className="pos-field">Width<input type="number" min="0.01" step="any" value={input.width ?? ''}
          onChange={event => setInput({ ...input, width: Number(event.target.value) })} required /></label>
          <label className="pos-field">Height<input type="number" min="0.01" step="any" value={input.height ?? ''}
            onChange={event => setInput({ ...input, height: Number(event.target.value) })} required /></label>
          <label className="pos-field">Unit<select value={input.dimension_unit ?? 'ft'} onChange={event => setInput({ ...input, dimension_unit: event.target.value as PosItemInput['dimension_unit'] })}>
            <option value="ft">Feet</option><option value="in">Inches</option><option value="cm">Centimeters</option><option value="m">Meters</option>
          </select></label></div>}
        {service.finishings.length > 0 && <label className="pos-field">Finishing<select value={input.finishing_id ?? ''} onChange={event => setInput({ ...input, finishing_id: event.target.value || undefined })}>
          <option value="">No finishing</option>{service.finishings.map(f => <option key={f.id} value={f.id}>{f.name} · {peso(f.rate)} / {f.rate_unit === 'sq_ft' ? 'sq ft' : 'item'}</option>)}
        </select></label>}
        {manager && <label className="pos-field">Manager price override per item (optional)<input type="number" min="0" step="0.01" value={input.unit_price_override ?? ''}
          onChange={event => { const value = event.target.value === '' ? undefined : Number(event.target.value); setInput({ ...input,
            unit_price_override: value, specifications: { ...input.specifications, price_override: value } }) }} />
          <span className="pos-help">Overrides the calculated base amount for each item; finishing is added separately.</span></label>}
        {custom && <><label className="pos-field">Customization details<textarea rows={2} value={input.specifications?.details ?? ''}
          onChange={event => setInput({ ...input, specifications: { ...input.specifications, details: event.target.value } })} required /></label>
          <label className="pos-field">Customer instructions<textarea rows={2} value={input.specifications?.instructions ?? ''}
            onChange={event => setInput({ ...input, specifications: { ...input.specifications, instructions: event.target.value } })} /></label>
          <label className="pos-field">Requested completion date<input type="datetime-local" value={localDateTime(input.requested_for)}
            onChange={event => setInput({ ...input, requested_for: event.target.value ? new Date(event.target.value).toISOString() : undefined })} /></label>
          <label className="pos-field">Artwork attachment <span className="pos-help">Private storage</span>
            <input type="file" accept="image/*,.pdf,.svg,.ai,.psd" onChange={event => setArtwork(event.target.files?.[0])} />
            {artwork && <span className="pos-file-name"><FileImage size={16} />{artwork.name}</span>}</label>
          <label className="pos-confirm"><input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} /> I confirmed these specifications with the customer.</label></>}
        {estimate && <div className="pos-estimate"><div><span>Calculated amount</span><strong>{peso(estimate.total)}</strong></div>
          {estimate.items[0].area_sq_ft && <small>Printing area: {estimate.items[0].area_sq_ft} sq ft per item</small>}</div>}
        {estimateError && <p className="pos-inline-error" role="alert">{estimateError}</p>}
        {error && <p className="pos-inline-error" role="alert">{error}</p>}
        <div className="pos-dialog-actions"><Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button type="submit" disabled={saving || !estimate}>{saving ? 'Adding…' : existing ? 'Save changes' : 'Add to order'}</Button></div>
      </form>
    </Dialog.Content></Dialog.Portal></Dialog.Root>
}

function CatalogSetupDialog({ open, onOpenChange, onSaved, catalog }: {
  open: boolean; onOpenChange: (open: boolean) => void; onSaved: () => Promise<void>; catalog: CatalogService[]
}) {
  const [tab, setTab] = useState<'service' | 'option' | 'material'>('service')
  const [category, setCategory] = useState('')
  const [name, setName] = useState('')
  const [kind, setKind] = useState<'quick' | 'area' | 'custom'>('quick')
  const [variant, setVariant] = useState('Standard')
  const [rate, setRate] = useState('')
  const [requiresInventory, setRequiresInventory] = useState(true)
  const [requiresPrintJob, setRequiresPrintJob] = useState(false)
  const [requiresArtwork, setRequiresArtwork] = useState(false)
  const [requiresQualityCheck, setRequiresQualityCheck] = useState(true)
  const [optionServiceId, setOptionServiceId] = useState('')
  const [optionType, setOptionType] = useState<'variant' | 'finishing'>('variant')
  const [optionName, setOptionName] = useState('')
  const [optionRate, setOptionRate] = useState('')
  const [optionRateUnit, setOptionRateUnit] = useState<'each' | 'sq_ft'>('each')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  async function save(event: FormEvent) {
    event.preventDefault(); setSaving(true); setError('')
    try {
      if (tab === 'service') {
        await createService({ category, name, kind, variant, rate: Number(rate),
          rateUnit: kind === 'area' ? 'sq_ft' : 'each', requiresInventory,
          requiresPrintJob: kind === 'custom' || requiresPrintJob,
          requiresArtwork: (kind === 'custom' || requiresPrintJob) && requiresArtwork,
          requiresQualityCheck })
      } else if (tab === 'option') {
        await addCatalogOption({ serviceId: optionServiceId, name: optionName, optionType,
          rate: Number(optionRate), rateUnit: optionRateUnit })
      }
      await onSaved(); onOpenChange(false)
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not save configuration.') }
    finally { setSaving(false) }
  }
  return <Dialog.Root open={open} onOpenChange={onOpenChange}><Dialog.Portal>
    <Dialog.Overlay className="pos-dialog-overlay" /><Dialog.Content className="pos-dialog" aria-describedby="pos-setup-description">
      <div className="pos-dialog-head"><div><Dialog.Title>Configure POS catalog</Dialog.Title><Dialog.Description id="pos-setup-description">Manager-only service and material setup.</Dialog.Description></div>
        <Dialog.Close className="icon-button" aria-label="Close catalog setup"><X size={19} /></Dialog.Close></div>
      <div className="pos-dialog-tabs"><button type="button" className={tab === 'service' ? 'active' : ''} onClick={() => setTab('service')}>New service</button>
        <button type="button" className={tab === 'option' ? 'active' : ''} onClick={() => setTab('option')}>Variant / finishing</button>
        <button type="button" className={tab === 'material' ? 'active' : ''} onClick={() => setTab('material')}>Material rule</button></div>
      <form className="pos-dialog-body" onSubmit={event => void save(event)}>
        {tab === 'service' ? <><label className="pos-field">Category<input value={category} onChange={event => setCategory(event.target.value)} required minLength={2} placeholder="Enter an actual shop category" /></label>
          <label className="pos-field">Service name<input value={name} onChange={event => setName(event.target.value)} required minLength={2} /></label>
          <label className="pos-field">Workflow<select value={kind} onChange={event => { const next = event.target.value as typeof kind; setKind(next); if (next === 'custom') setRequiresPrintJob(true) }}>
            <option value="quick">Quick sale</option><option value="area">Size-based printing</option><option value="custom">Customized order</option></select></label>
          <div className="pos-dimensions"><label className="pos-field">Variant<input value={variant} onChange={event => setVariant(event.target.value)} required /></label>
            <label className="pos-field">Rate (PHP / {kind === 'area' ? 'sq ft' : 'item'})<input type="number" min="0" step="0.01" value={rate} onChange={event => setRate(event.target.value)} required /></label></div>
          <label className="pos-confirm"><input type="checkbox" checked={requiresInventory} onChange={event => setRequiresInventory(event.target.checked)} /> This service consumes physical materials</label>
          <label className="pos-confirm"><input type="checkbox" checked={kind === 'custom' || requiresPrintJob} disabled={kind === 'custom'} onChange={event => setRequiresPrintJob(event.target.checked)} /> Create a print job for this service</label>
          {(kind === 'custom' || requiresPrintJob) && <>
            <label className="pos-confirm"><input type="checkbox" checked={requiresArtwork} onChange={event => setRequiresArtwork(event.target.checked)} /> Require customer artwork approval before production</label>
            <label className="pos-confirm"><input type="checkbox" checked={requiresQualityCheck} onChange={event => setRequiresQualityCheck(event.target.checked)} /> Require quality inspection before pickup</label>
          </>}
          {requiresInventory && <p className="pos-help">Configure a material rule before checking out this service.</p>}</> : tab === 'option' ?
          <><label className="pos-field">Service<select value={optionServiceId} onChange={event => { const next = event.target.value; setOptionServiceId(next); setOptionRateUnit(catalog.find(s => s.id === next)?.kind === 'area' ? 'sq_ft' : 'each') }} required><option value="">Select service</option>
            {catalog.map(service => <option key={service.id} value={service.id}>{service.name}</option>)}</select></label>
            <div className="pos-two-fields"><label className="pos-field">Option type<select value={optionType} onChange={event => setOptionType(event.target.value as typeof optionType)}><option value="variant">Variant</option><option value="finishing">Finishing</option></select></label>
              <label className="pos-field">Name<input value={optionName} onChange={event => setOptionName(event.target.value)} required /></label></div>
            <div className="pos-two-fields"><label className="pos-field">Rate (PHP)<input type="number" min="0" step="0.01" value={optionRate} onChange={event => setOptionRate(event.target.value)} required /></label>
              <label className="pos-field">Pricing unit<select value={optionRateUnit} onChange={event => setOptionRateUnit(event.target.value as typeof optionRateUnit)}><option value="each">Per item</option><option value="sq_ft">Per sq ft</option></select></label></div></> :
          <div className="pos-help">Create and receive materials in Inventory, then configure each service material rule from its material details. This keeps POS reservations and production consumption on the same stock ledger.
            <p><Link className="btn btn-secondary" to="/inventory" onClick={() => onOpenChange(false)}>Open Inventory</Link></p></div>}
        {error && <p className="pos-inline-error" role="alert">{error}</p>}
        <div className="pos-dialog-actions"><Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>Cancel</Button>
          {tab !== 'material' && <Button type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save configuration'}</Button>}</div>
      </form>
    </Dialog.Content></Dialog.Portal></Dialog.Root>
}

function PosWorkspace({ preview, role, userId }: { preview: boolean; role: 'manager' | 'employee' | null; userId?: string }) {
  const [searchParams] = useSearchParams()
  const printJobIntent = searchParams.get('intent') === 'print-job'
  const [catalog, setCatalog] = useState<CatalogService[]>(preview ? previewCatalog : [])
  const [loading, setLoading] = useState(!preview)
  const [catalogError, setCatalogError] = useState('')
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('all')
  const [sort, setSort] = useState('name')
  const [availability, setAvailability] = useState(printJobIntent ? 'jobs' : 'all')
  const [page, setPage] = useState(0)
  const [cart, setCart] = useState<CartItem[]>([])
  const [quote, setQuote] = useState<PosQuote | null>(null)
  const [quoteLoading, setQuoteLoading] = useState(false)
  const [quoteError, setQuoteError] = useState('')
  const [configService, setConfigService] = useState<CatalogService | null>(null)
  const [editing, setEditing] = useState<CartItem | undefined>()
  const [configOpen, setConfigOpen] = useState(false)
  const [setupOpen, setSetupOpen] = useState(false)
  const [followupOpen, setFollowupOpen] = useState(false)
  const [mobileCart, setMobileCart] = useState(false)
  const cartPanelRef = useRef<HTMLElement>(null)
  const cartTriggerRef = useRef<HTMLButtonElement>(null)
  const [adding, setAdding] = useState('')
  const addingRef = useRef(false)
  const requestId = useRef(crypto.randomUUID())
  const [customer, setCustomer] = useState<CustomerInput>(initialCustomer)
  const [customerSearch, setCustomerSearch] = useState('')
  const [customerMatches, setCustomerMatches] = useState<Customer[]>([])
  const [customerError, setCustomerError] = useState('')
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'bank_transfer' | 'none'>('cash')
  const [deposit, setDeposit] = useState('')
  const [received, setReceived] = useState('')
  const [reference, setReference] = useState('')
  const [paymentDate, setPaymentDate] = useState(localDateOnly)
  const [proof, setProof] = useState<File | undefined>()
  const [proofPath, setProofPath] = useState('')
  const [discount, setDiscount] = useState('0')
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState('')
  const [success, setSuccess] = useState<{ reference: string; status: string; replayed: boolean } | null>(null)
  const [draftId, setDraftId] = useState('')
  const [draftReference, setDraftReference] = useState('')

  const refreshCatalog = useCallback(async () => {
    if (preview) return
    setLoading(true); setCatalogError('')
    try { setCatalog(await loadCatalog()) }
    catch (reason) { setCatalogError(reason instanceof Error ? reason.message : 'Could not load services.') }
    finally { setLoading(false) }
  }, [preview])
  useEffect(() => { void refreshCatalog() }, [refreshCatalog])

  useEffect(() => {
    if (!mobileCart) return
    const oldOverflow = document.body.style.overflow
    const cartTrigger = cartTriggerRef.current
    document.body.style.overflow = 'hidden'
    cartPanelRef.current?.querySelector<HTMLButtonElement>('.pos-cart-close')?.focus()
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') { setMobileCart(false); return }
      if (event.key !== 'Tab' || !cartPanelRef.current) return
      const controls = [...cartPanelRef.current.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href]')]
      if (!controls.length) return
      const first = controls[0], last = controls[controls.length - 1]
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus() }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus() }
    }
    document.addEventListener('keydown', onKey)
    return () => { document.body.style.overflow = oldOverflow; document.removeEventListener('keydown', onKey); cartTrigger?.focus() }
  }, [mobileCart])

  useEffect(() => {
    if (preview || customerSearch.trim().length < 2) { setCustomerMatches([]); return }
    let active = true
    const timer = window.setTimeout(() => { void searchCustomers(customerSearch).then(matches => {
      if (active) { setCustomerMatches(matches); setCustomerError('') }
    }).catch(reason => { if (active) setCustomerError(reason instanceof Error ? reason.message : 'Customer search failed.') }) }, 250)
    return () => { active = false; window.clearTimeout(timer) }
  }, [customerSearch, preview])

  useEffect(() => {
    if (!cart.length) { setQuote(null); setQuoteError(''); setQuoteLoading(false); return }
    let active = true
    setQuoteLoading(true)
    void Promise.resolve().then(() => preview ? previewQuote(cart.map(c => c.input), Number(discount) || 0)
      : quoteCart(cart.map(c => c.input), Number(discount) || 0))
      .then(value => { if (active) { setQuote(value); setQuoteError('') } })
      .catch(reason => { if (active) { setQuote(null); setQuoteError(reason instanceof Error ? reason.message : 'Could not calculate order.') } })
      .finally(() => { if (active) setQuoteLoading(false) })
    return () => { active = false }
  }, [cart, discount, preview])

  const categories = useMemo(() => [...new Map(catalog.map(s => [s.category.id, s.category])).values()], [catalog])
  const filtered = useMemo(() => catalog.filter(s => {
    const matchesSearch = `${s.name} ${s.category.name} ${s.variants.map(v => v.name).join(' ')}`.toLowerCase().includes(search.toLowerCase())
    return matchesSearch && (category === 'all' || s.category.id === category)
      && (availability !== 'ready' || s.materialReady)
      && (availability !== 'jobs' || s.requires_print_job)
  }).sort((a, b) => sort === 'category' ? a.category.name.localeCompare(b.category.name) || a.name.localeCompare(b.name)
    : a.name.localeCompare(b.name)), [catalog, search, category, sort, availability])
  const pageCount = Math.max(1, Math.ceil(filtered.length / 8))
  const pageRows = filtered.slice(Math.min(page, pageCount - 1) * 8, (Math.min(page, pageCount - 1) + 1) * 8)
  const hasJobs = cart.some(c => catalog.some(s => s.requires_print_job && s.variants.some(v => v.id === c.input.variant_id)))
  const hasNoJobs = cart.length > 0 && !hasJobs
  const due = quote?.total ?? 0
  const saleAmount = due
  const jobDeposit = Number(deposit) || 0
  const paymentAmount = hasJobs ? jobDeposit : saleAmount
  const change = paymentMethod === 'cash' ? Math.max(0, (Number(received) || 0) - paymentAmount) : 0
  const paymentReady = paymentMethod === 'none' || (paymentAmount > 0 && paymentAmount <= due &&
    (paymentMethod === 'cash' ? Number(received) >= paymentAmount : !!reference.trim()))
  const unreadyInCart = cart.some(item => catalog.some(service => !service.materialReady && service.variants.some(v => v.id === item.input.variant_id)))

  function markChanged() { requestId.current = crypto.randomUUID(); setSuccess(null); setSubmitError('') }
  function openConfig(service: CatalogService, item?: CartItem) { setConfigService(service); setEditing(item); setConfigOpen(true) }
  function mergeOrAppend(input: PosItemInput, artwork?: File, existingKey?: string) {
    markChanged()
    setCart(current => {
      if (existingKey) return current.map(c => c.key === existingKey ? { key: existingKey, input, artwork } : c)
      const signature = JSON.stringify({ ...input, quantity: 0 })
      const match = current.find(c => !artwork && !c.artwork && JSON.stringify({ ...c.input, quantity: 0 }) === signature)
      if (match) return current.map(c => c.key === match.key ? { ...c, input: { ...c.input, quantity: c.input.quantity + input.quantity } } : c)
      return [...current, { key: crypto.randomUUID(), input, artwork }]
    })
  }
  async function addService(service: CatalogService) {
    if (service.kind !== 'quick' || service.variants.length !== 1 || service.finishings.length) { openConfig(service); return }
    if (addingRef.current) return
    addingRef.current = true; setAdding(service.id)
    try {
      const input = { variant_id: service.variants[0].id, quantity: 1 }
      if (preview) previewQuote([input]); else await quoteCart([input], 0)
      mergeOrAppend(input)
    } catch (reason) { setSubmitError(reason instanceof Error ? reason.message : 'Could not add service.') }
    finally { addingRef.current = false; setAdding('') }
  }
  async function saveConfig(input: PosItemInput, artwork?: File) {
    if (preview) previewQuote([input]); else await quoteCart([input], 0)
    mergeOrAppend(input, artwork, editing?.key)
  }
  function quantityChange(key: string, quantity: number) {
    if (!Number.isInteger(quantity) || quantity < 1) return
    const current = cart.find(item => item.key === key)
    const service = catalog.find(s => s.variants.some(v => v.id === current?.input.variant_id))
    if (service && quantity > service.max_quantity) return
    markChanged(); setCart(items => items.map(c => c.key === key ? { ...c, input: { ...c.input, quantity } } : c))
  }
  function remove(key: string) { markChanged(); setCart(items => items.filter(c => c.key !== key)) }
  function updateCustomer(part: Partial<CustomerInput>) { markChanged(); setCustomer(c => ({ ...c, ...part, id: part.id ?? undefined })) }

  async function resumeDraft(order: SavedOrder) {
    if (cart.length && !window.confirm('Replace the current unsaved order with this draft?')) return
    const saved = await loadDraftItems(order.id)
    if (!saved.length) throw new Error('Draft has no items.')
    const restored: CartItem[] = saved.map(item => {
      const service = catalog.find(s => s.variants.some(v => v.id === item.variant_id))
      if (!service) throw new Error(`Service ${item.service_name} is no longer available. Ask a manager to review this draft.`)
      const finishing = item.finishing_name ? service.finishings.find(f => f.name === item.finishing_name) : undefined
      if (item.finishing_name && !finishing) throw new Error(`Finishing ${item.finishing_name} is no longer available.`)
      return { key: crypto.randomUUID(), input: { variant_id: item.variant_id, quantity: item.quantity,
        ...(item.width && item.height ? { width: item.width, height: item.height,
          dimension_unit: item.dimension_unit as PosItemInput['dimension_unit'] } : {}),
        ...(finishing ? { finishing_id: finishing.id } : {}),
        specifications: item.specifications as PosItemInput['specifications'],
        ...(item.artwork_path ? { artwork_path: item.artwork_path } : {}),
        ...(item.requested_for ? { requested_for: item.requested_for } : {}) } }
    })
    setCart(restored)
    setCustomer({ id: order.customer_id ?? undefined, name: order.customer_name ?? undefined,
      phone: order.customer_phone ?? undefined, email: order.customer_email ?? undefined,
      source: order.source, instructions: order.instructions ?? undefined })
    setDiscount(String(order.discount)); setDraftId(order.id); setDraftReference(order.reference)
    setPaymentMethod(restored.some(c => catalog.some(s => s.requires_print_job && s.variants.some(v => v.id === c.input.variant_id))) ? 'none' : 'cash')
    markChanged()
  }

  async function checkout(action: 'draft' | 'sale' | 'job') {
    if (preview) { setSubmitError('Design preview cannot save orders. Sign in to the live workspace to transact.'); return }
    if (!quote || quoteLoading || !userId || submitting) return
    setSubmitError(''); setSubmitting(true)
    try {
      let payment: PaymentInput = null
      if (action !== 'draft' && paymentMethod !== 'none' && !(action === 'job' && paymentAmount === 0)) {
        if (!Number.isFinite(paymentAmount) || paymentAmount <= 0 || paymentAmount > due) throw new Error('Enter a valid payment amount.')
        if (paymentMethod === 'cash') {
          if (!Number.isFinite(Number(received)) || Number(received) < paymentAmount) throw new Error('Cash received is less than the payment amount.')
          payment = { method: 'cash', amount: paymentAmount, received: Number(received) }
        } else {
          if (!reference.trim()) throw new Error('Bank transfer reference is required.')
          payment = { method: 'bank_transfer', amount: paymentAmount, reference: reference.trim(), payment_date: paymentDate }
          if (proofPath) payment.proof_path = proofPath
          else if (proof) { payment.proof_path = await uploadPrivateFile('digitalshift-payment-proofs', userId, proof); setProofPath(payment.proof_path) }
        }
      }
      if (action === 'sale' && !payment) throw new Error('Payment is required for a quick sale.')
      if (action === 'job' && (!customer.name?.trim() || !customer.phone?.trim())) throw new Error('Customer name and phone are required for print jobs.')
      const items = await Promise.all(cart.map(async cartItem => ({ ...cartItem.input,
        ...(cartItem.artwork && !cartItem.input.artwork_path
          ? { artwork_path: await uploadPrivateFile('digitalshift-artwork', userId, cartItem.artwork),
            specifications: { ...cartItem.input.specifications, artwork_name: cartItem.artwork.name } } : {}) })))
      if (items.some((item, index) => item.artwork_path !== cart[index].input.artwork_path)) {
        setCart(current => current.map((item, index) => ({ ...item, input: items[index] })))
      }
      const latest = await quoteCart(items, Number(discount) || 0)
      if (latest.total !== quote.total) { setQuote(latest); throw new Error('The service price changed. Review the updated total and submit again.') }
      const result = await submitOrder({ requestId: requestId.current, action, items, customer, payment,
        discount: Number(discount) || 0, expectedTotal: quote.total, draftId: draftId || undefined })
      setSuccess({ reference: result.reference, status: result.status, replayed: result.replayed })
      setCart([]); setMobileCart(false); requestId.current = crypto.randomUUID(); setDeposit(''); setReceived(''); setReference(''); setProof(undefined); setProofPath(''); setDraftId(''); setDraftReference('')
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : 'Checkout failed.'
      setSubmitError(message.includes('POS_PRICE_CHANGED') ? 'The service price changed. Review the order and submit again.' : message)
    } finally { setSubmitting(false) }
  }

  return <div className="pos-page">
    <div className="pos-page-head"><div><span className="page-eyebrow">SALES WORKSPACE</span><h1>Point of Sale</h1><p>Select a service, configure the print, and review the current order.</p></div>
      <div className="pos-head-actions">{!preview && userId && <Button variant="secondary" onClick={() => setFollowupOpen(true)}>Orders & jobs</Button>}
        {role === 'manager' && !preview && <Button variant="secondary" onClick={() => setSetupOpen(true)}>Configure catalog</Button>}
        <Button ref={cartTriggerRef} className="pos-mobile-cart-trigger" variant="secondary" onClick={() => setMobileCart(true)}><ShoppingCart size={18} /> Current Order {cart.length > 0 && <span>{cart.length}</span>}</Button></div></div>
    {preview && <div className="pos-preview-banner" role="status">DESIGN PREVIEW · Sample services and prices for layout review only. No transaction will be saved. <Link to="/login">Employee sign in</Link></div>}
    {draftId && <div className="pos-resumed-draft" role="status">Resuming draft <strong>{draftReference}</strong>. Current catalog prices will be checked again before submission.</div>}
    {success && <div className="pos-success" role="status"><Check size={20} /><span>Order <strong>{success.reference}</strong> saved {success.status === 'awaiting_payment' ? 'awaiting bank-transfer verification' : `as ${success.status.replace('_', ' ')}`}.{success.replayed && ' Existing request returned safely.'}</span><button type="button" onClick={() => setSuccess(null)} aria-label="Dismiss confirmation"><X size={18} /></button></div>}
    {submitError && <div className="pos-submit-error" role="alert">{submitError}<button type="button" onClick={() => setSubmitError('')} aria-label="Dismiss error"><X size={17} /></button></div>}
    <div className="pos-workspace">
      <section className="pos-catalog-panel" aria-label="Service catalog">
        <div className="pos-panel-title"><div><h2>Services</h2><p>{loading ? 'Loading catalog…' : `${filtered.length} available ${filtered.length === 1 ? 'service' : 'services'}`}</p></div></div>
        <div className="pos-toolbar"><label className="pos-search"><Search size={18} aria-hidden="true" /><span className="sr-only">Search services</span>
          <input type="search" placeholder="Search services" value={search} onChange={event => { setSearch(event.target.value); setPage(0) }} /></label>
          <label className="pos-select"><span className="sr-only">Category</span><select value={category} onChange={event => { setCategory(event.target.value); setPage(0) }}><option value="all">All categories</option>
            {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select><ChevronDown size={15} /></label>
          <label className="pos-select"><ArrowDownUp size={16} aria-hidden="true" /><span className="sr-only">Sort services</span><select value={sort} onChange={event => setSort(event.target.value)}><option value="name">Name</option><option value="category">Category</option></select><ChevronDown size={15} /></label>
          <label className="pos-select"><span className="sr-only">Availability</span><select value={availability} onChange={event => { setAvailability(event.target.value); setPage(0) }}><option value="all">All services</option><option value="ready">Ready for checkout</option><option value="jobs">Print-job services</option></select><ChevronDown size={15} /></label></div>
        {loading ? <LoadingState label="Loading services…" /> : catalogError ? <ErrorState message={catalogError} action={<Button variant="secondary" onClick={() => void refreshCatalog()}>Retry</Button>} /> :
          pageRows.length ? <><div className="pos-table-scroll"><table className="pos-service-table"><thead><tr><th>Service</th><th>Category</th><th>Pricing</th><th>Availability</th><th><span className="sr-only">Action</span></th></tr></thead>
            <tbody>{pageRows.map(service => <tr key={service.id}><td><strong>{service.name}</strong><small>{service.kind === 'area' ? 'Size-based printing' : service.kind === 'custom' ? 'Customized order' : 'Quick sale'}</small></td>
              <td>{service.category.name}</td><td><strong>{service.variants.length === 1 ? peso(service.variants[0].rate) : `From ${peso(Math.min(...service.variants.map(v => v.rate)))}`}</strong>
                <small>per {service.variants[0].rate_unit === 'sq_ft' ? 'sq ft' : 'item'}</small></td>
              <td><span className={`pos-availability ${service.materialReady ? 'ready' : 'setup'}`}>{service.materialReady ? 'Available' : 'Material setup needed'}</span></td>
              <td><button className="pos-add-button" type="button" disabled={!!adding || !service.materialReady} onClick={() => void addService(service)} aria-label={`Add ${service.name}`} title={!service.materialReady ? 'Configure material requirements before checkout' : undefined}><Plus size={16} /> {adding === service.id ? 'Adding…' : 'Add'}</button></td></tr>)}</tbody></table></div>
            <div className="pos-pagination"><span>Showing {Math.min(page, pageCount - 1) * 8 + 1}–{Math.min((Math.min(page, pageCount - 1) + 1) * 8, filtered.length)} of {filtered.length}</span><div><button type="button" disabled={page === 0} onClick={() => setPage(p => p - 1)}>Previous</button><span>{Math.min(page, pageCount - 1) + 1} / {pageCount}</span><button type="button" disabled={page >= pageCount - 1} onClick={() => setPage(p => p + 1)}>Next</button></div></div></> :
          <div className="pos-catalog-empty"><PackageOpen size={29} /><h3>{catalog.length ? 'No matching services' : 'No services configured yet'}</h3><p>{catalog.length ? 'Try a different search or filter.' : 'A manager must configure service rates and material rules before live checkout.'}</p>
            {!catalog.length && <Link to={preview ? '/preview/services' : '/services'}>Services & Pricing →</Link>}
            {!catalog.length && role === 'manager' && !preview && <Button onClick={() => setSetupOpen(true)}>Configure first service</Button>}</div>}
      </section>
      <aside ref={cartPanelRef} className={`pos-order-panel ${mobileCart ? 'pos-order-open' : ''}`} role={mobileCart ? 'dialog' : undefined} aria-modal={mobileCart ? 'true' : undefined} aria-label="Current order">
        <div className="pos-order-head"><div><h2>Current Order</h2><p>{cart.length} {cart.length === 1 ? 'service' : 'services'} selected</p></div><button type="button" className="pos-cart-close icon-button" aria-label="Close current order" onClick={() => setMobileCart(false)}><X size={20} /></button></div>
        <div className="pos-order-scroll">
          {cart.length ? <div className="pos-cart-items">{cart.map((item, index) => {
            const service = catalog.find(s => s.variants.some(v => v.id === item.input.variant_id))
            const line = quote?.items[index]
            return <div className="pos-cart-item" key={item.key}><div className="pos-cart-item-top"><div><strong>{service?.name ?? line?.service_name}</strong><p>{service && itemDescription(item.input, service)}</p></div>
              <button className="pos-icon-action" type="button" onClick={() => remove(item.key)} aria-label={`Remove ${service?.name ?? 'item'}`}><Trash2 size={17} /></button></div>
              <div className="pos-cart-item-bottom"><div className="pos-quantity"><button type="button" onClick={() => quantityChange(item.key, item.input.quantity - 1)} disabled={item.input.quantity <= 1} aria-label="Decrease quantity"><Minus size={15} /></button><span>{item.input.quantity}</span><button type="button" onClick={() => quantityChange(item.key, item.input.quantity + 1)} disabled={!!service && item.input.quantity >= service.max_quantity} aria-label="Increase quantity"><Plus size={15} /></button></div>
                <button className="pos-edit-link" type="button" disabled={!service} onClick={() => service && openConfig(service, item)}>Edit</button><strong>{line ? peso(line.line_total) : 'Calculating…'}</strong></div></div>
          })}</div> : <div className="pos-cart-empty"><ShoppingCart size={25} /><strong>Your order is empty</strong><p>Add a service from the catalog to begin.</p></div>}
          <div className="pos-order-section"><h3>Customer</h3><label className="pos-field">Find an existing customer<input type="search" value={customerSearch} onChange={event => setCustomerSearch(event.target.value)} placeholder="Search name or phone" /></label>
            {customerMatches.length > 0 && <div className="pos-customer-matches">{customerMatches.map(match => <button key={match.id} type="button" onClick={() => { setCustomer({ id: match.id, name: match.name, phone: match.phone ?? undefined, email: match.email ?? undefined, source: customer.source }); setCustomerSearch(''); setCustomerMatches([]); markChanged() }}>{match.name}<small>{match.phone}</small></button>)}</div>}
            {customerError && <p className="pos-inline-error" role="alert">{customerError}</p>}
            <div className="pos-two-fields"><label className="pos-field">Name{hasJobs ? ' *' : ''}<input value={customer.name ?? ''} onChange={event => updateCustomer({ name: event.target.value })} placeholder="Walk-in optional" /></label>
              <label className="pos-field">Contact{hasJobs ? ' *' : ''}<input type="tel" value={customer.phone ?? ''} onChange={event => updateCustomer({ phone: event.target.value })} /></label></div>
            <div className="pos-two-fields"><label className="pos-field">Email<input type="email" value={customer.email ?? ''} onChange={event => updateCustomer({ email: event.target.value })} /></label>
              <label className="pos-field">Order source<select value={customer.source} onChange={event => updateCustomer({ source: event.target.value as CustomerInput['source'] })}><option value="walk_in">Walk-in</option><option value="messenger">Messenger</option><option value="viber">Viber</option><option value="phone">Phone</option><option value="other">Other</option></select></label></div>
            {hasJobs && <label className="pos-field">Order instructions<textarea rows={2} value={customer.instructions ?? ''} onChange={event => updateCustomer({ instructions: event.target.value })} /></label>}</div>
          <div className="pos-order-section"><h3>Payment</h3><div className="pos-payment-tabs" role="group" aria-label="Payment method"><button type="button" className={paymentMethod === 'cash' ? 'active' : ''} onClick={() => { setPaymentMethod('cash'); markChanged() }}>Cash</button>
            <button type="button" className={paymentMethod === 'bank_transfer' ? 'active' : ''} onClick={() => { setPaymentMethod('bank_transfer'); markChanged() }}>Bank transfer</button>
            {hasJobs && <button type="button" className={paymentMethod === 'none' ? 'active' : ''} onClick={() => { setPaymentMethod('none'); markChanged() }}>No deposit</button>}</div>
            {hasJobs && paymentMethod !== 'none' && <label className="pos-field">Deposit amount<input type="number" min="0.01" max={due} step="0.01" value={deposit} onChange={event => { setDeposit(event.target.value); markChanged() }} placeholder="0.00" /></label>}
            {paymentMethod === 'cash' && <><label className="pos-field">Cash received<input type="number" min="0" step="0.01" value={received} onChange={event => { setReceived(event.target.value); markChanged() }} placeholder="0.00" /></label>
              <div className="pos-payment-note">Change <strong>{peso(change)}</strong></div></>}
            {paymentMethod === 'bank_transfer' && <><label className="pos-field">Transfer reference<input value={reference} onChange={event => { setReference(event.target.value); markChanged() }} /></label>
              <label className="pos-field">Payment date<input type="date" value={paymentDate} onChange={event => { setPaymentDate(event.target.value); markChanged() }} /></label>
              <label className="pos-field">Proof (optional)<input type="file" accept="image/*,.pdf" onChange={event => { setProof(event.target.files?.[0]); setProofPath(''); markChanged() }} /></label>
              <p className="pos-help"><CreditCard size={15} /> Transfer remains pending until a manager verifies it. It does not reduce the balance.</p></>}
          </div>
          {role === 'manager' && <div className="pos-order-section"><label className="pos-field">Manager discount (PHP)<input type="number" min="0" max={quote?.subtotal ?? 0} step="0.01" value={discount} onChange={event => { setDiscount(event.target.value); markChanged() }} /></label></div>}
        </div>
        <div className="pos-order-footer"><div className="pos-total-row"><span>Subtotal</span><strong>{quote ? peso(quote.subtotal) : peso(0)}</strong></div>
          {Number(discount) > 0 && <div className="pos-total-row"><span>Discount</span><strong>−{peso(Number(discount))}</strong></div>}
          <div className="pos-grand-total"><span>Grand total</span><strong>{quote ? peso(quote.total) : peso(0)}</strong></div>
          {quoteError && <p className="pos-inline-error" role="alert">{quoteError}</p>}
          <div className="pos-checkout-actions"><Button variant="secondary" disabled={!cart.length || !quote || quoteLoading || submitting || preview || !!draftId} title={draftId ? 'Submit the resumed draft to finish it' : undefined} onClick={() => void checkout('draft')}>Save Draft</Button>
            {hasJobs ? <Button disabled={!quote || quoteLoading || submitting || preview || unreadyInCart || !customer.name?.trim() || !customer.phone?.trim() || (paymentAmount > 0 && !paymentReady)} onClick={() => void checkout('job')}>{submitting ? 'Saving…' : 'Create Print Job'}</Button>
              : <Button disabled={!hasNoJobs || !quote || quoteLoading || submitting || preview || unreadyInCart || !paymentReady || paymentMethod === 'none'} onClick={() => void checkout('sale')}>{submitting ? 'Saving…' : paymentMethod === 'bank_transfer' ? 'Submit for Verification' : 'Complete Sale'}</Button>}</div>
          {preview && <p className="pos-preview-foot">Checkout is disabled in design preview.</p>}</div>
      </aside>
    </div>
    {mobileCart && <button className="pos-mobile-scrim" aria-label="Close current order" onClick={() => setMobileCart(false)} />}
    <ConfigurationDialog service={configService} existing={editing} open={configOpen} onOpenChange={setConfigOpen} onSave={saveConfig} preview={preview} manager={role === 'manager'} />
    {role === 'manager' && !preview && <CatalogSetupDialog open={setupOpen} onOpenChange={setSetupOpen} onSaved={refreshCatalog} catalog={catalog} />}
    {!preview && userId && <PosFollowupDialog open={followupOpen} onOpenChange={setFollowupOpen} manager={role === 'manager'} userId={userId} onLoadDraft={resumeDraft} />}
  </div>
}

function LivePosPage() {
  const { role, session } = useAuth()
  if (!isSupabaseConfigured) return <div className="page-content"><ErrorState message="Supabase is not configured for live POS." /></div>
  return <PosWorkspace preview={false} role={role} userId={session?.user.id} />
}

export function PosPage({ mode }: { mode: 'live' | 'preview' }) {
  return mode === 'preview' ? <PosWorkspace preview role={null} /> : <LivePosPage />
}
