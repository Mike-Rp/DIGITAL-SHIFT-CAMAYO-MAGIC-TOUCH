import * as Dialog from '@radix-ui/react-dialog'
import { useDeferredValue, useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { Button } from '../../components/ui/Button'
import { recordStock, requestAdjustment, saveLookup, saveMaterial, saveRequirement,
  listMaterials, getMaterial, type InventoryOptions, type Material, type MaterialInput } from './inventoryApi'
import { stockNumber, stockUnits } from './inventoryUtils'
import { previewDetails, previewMaterials } from './inventoryPreview'

type Common = { open: boolean; onOpenChange: (open: boolean) => void; onSaved: () => Promise<void>; preview: boolean }
type FieldProps = { label: string; children: ReactNode }
function Field({ label, children }: FieldProps) { return <label className="inv-field"><span>{label}</span>{children}</label> }
function Modal({ open, onOpenChange, title, description, children }: Common & {
  title: string; description: string; children: ReactNode
}) {
  return <Dialog.Root open={open} onOpenChange={onOpenChange}><Dialog.Portal>
    <Dialog.Overlay className="inv-overlay" />
    <Dialog.Content className="inv-modal" aria-describedby="inventory-dialog-description">
      <div className="inv-dialog-head"><div><Dialog.Title>{title}</Dialog.Title>
        <Dialog.Description id="inventory-dialog-description">{description}</Dialog.Description></div>
        <Dialog.Close className="icon-button" aria-label="Close dialog"><X size={19} /></Dialog.Close></div>
      {children}
    </Dialog.Content></Dialog.Portal>
  </Dialog.Root>
}
const emptyMaterial: MaterialInput = {
  name: '', code: '', category_id: '', supplier_id: '', specification: '', description: '',
  notes: '', unit: 'pieces', width_ft: null, reorder_threshold: 0, unit_cost: null, active: true,
}
export function MaterialDialog({ material, options, ...common }: Common & {
  material: Material | null; options: InventoryOptions
}) {
  const [form, setForm] = useState<MaterialInput>(emptyMaterial)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    setForm(material ? { name: material.name, code: material.code ?? '',
      category_id: material.category_id ?? '', supplier_id: material.supplier_id ?? '',
      specification: material.specification ?? '', description: material.description ?? '',
      notes: material.notes ?? '', unit: material.unit, width_ft: material.width_ft,
      reorder_threshold: material.reorder_threshold, unit_cost: material.unit_cost,
      active: material.active } : emptyMaterial)
    setError('')
  }, [material, common.open])
  function set<K extends keyof MaterialInput>(key: K, value: MaterialInput[K]) {
    setForm(previous => ({ ...previous, [key]: value }))
  }
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (common.preview) return
    setBusy(true); setError('')
    try { await saveMaterial(material?.id ?? null, form); await common.onSaved(); common.onOpenChange(false) }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Material could not be saved.') }
    finally { setBusy(false) }
  }
  return <Modal {...common} title={material ? 'Edit material' : 'Add material'}
    description="Define the material first. Record physical stock separately.">
    <form className="inv-form" onSubmit={event => void submit(event)}>
      <div className="inv-form-grid">
        <Field label="Material name"><input required minLength={2} maxLength={120} value={form.name}
          onChange={e => set('name', e.target.value)} /></Field>
        <Field label="Material code / SKU"><input required maxLength={40} pattern="[A-Za-z0-9][A-Za-z0-9._-]{1,39}"
          value={form.code} onChange={e => set('code', e.target.value.toUpperCase())} /></Field>
        <Field label="Category"><select required value={form.category_id} onChange={e => set('category_id', e.target.value)}>
          <option value="">Select category</option>{options.categories.filter(x => x.active || x.id === material?.category_id)
            .map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>
        <Field label="Preferred supplier"><select value={form.supplier_id ?? ''} onChange={e => set('supplier_id', e.target.value)}>
          <option value="">None</option>{options.suppliers.filter(x => x.active || x.id === material?.supplier_id)
            .map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>
        <Field label="Base stock unit"><select value={form.unit} onChange={e => set('unit', e.target.value)}>
          {stockUnits.map(unit => <option key={unit} value={unit}>{unit}</option>)}</select></Field>
        <Field label={`Reorder threshold (${form.unit})`}><input type="number" required min={0} step="any"
          value={form.reorder_threshold} onChange={e => set('reorder_threshold', Number(e.target.value))} /></Field>
        <Field label="Specification / variant"><input maxLength={160} value={form.specification ?? ''}
          onChange={e => set('specification', e.target.value)} placeholder="e.g. 5 ft width, 230 gsm" /></Field>
        <Field label="Roll width (ft), if applicable"><input type="number" min="0.0001" step="any"
          value={form.width_ft ?? ''} onChange={e => set('width_ft', e.target.value ? Number(e.target.value) : null)} /></Field>
        <Field label="Unit cost (PHP, Manager only)"><input type="number" min={0} step="0.01"
          value={form.unit_cost ?? ''} onChange={e => set('unit_cost', e.target.value ? Number(e.target.value) : null)} /></Field>
        <Field label="Status"><select value={form.active ? 'active' : 'inactive'}
          onChange={e => set('active', e.target.value === 'active')}>
          <option value="active">Active</option><option value="inactive">Inactive</option></select></Field>
      </div>
      <Field label="Description"><textarea rows={2} maxLength={2000} value={form.description ?? ''}
        onChange={e => set('description', e.target.value)} /></Field>
      <Field label="Notes"><textarea rows={2} maxLength={2000} value={form.notes ?? ''}
        onChange={e => set('notes', e.target.value)} /></Field>
      {!options.categories.some(x => x.active) && <p className="inv-hint">Create a material category before adding materials.</p>}
      {common.preview && <p className="inv-hint">Design preview is read-only. Sign in to save business records.</p>}
      {error && <p className="inv-error" role="alert">{error}</p>}
      <div className="inv-form-actions"><Button type="button" variant="secondary" onClick={() => common.onOpenChange(false)}>Cancel</Button>
        <Button type="submit" disabled={busy || common.preview || !options.categories.some(x => x.active)}>
          {busy ? 'Saving…' : material ? 'Save Changes' : 'Add Material'}</Button></div>
    </form>
  </Modal>
}

export function LookupDialog({ kind, options, ...common }: Common & {
  kind: 'category' | 'supplier'; options: InventoryOptions
}) {
  const entries = kind === 'category' ? options.categories : options.suppliers
  const [selected, setSelected] = useState('')
  const [name, setName] = useState('')
  const [contact, setContact] = useState('')
  const [active, setActive] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => { setSelected(''); setName(''); setContact(''); setActive(true); setError('') },
    [kind, common.open])
  function choose(id: string) {
    const entry = entries.find(x => x.id === id)
    setSelected(id); setName(entry?.name ?? ''); setContact(entry?.contact ?? ''); setActive(entry?.active ?? true)
  }
  async function submit(event: FormEvent) {
    event.preventDefault(); if (common.preview) return
    setBusy(true); setError('')
    try { await saveLookup(kind, selected || null, { name, contact, active })
      await common.onSaved(); common.onOpenChange(false) }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'List item could not be saved.') }
    finally { setBusy(false) }
  }
  return <Modal {...common} title={kind === 'category' ? 'Material categories' : 'Suppliers'}
    description="Managers can add, edit, and deactivate inventory list entries.">
    <form className="inv-form" onSubmit={event => void submit(event)}>
      <Field label="Entry"><select value={selected} onChange={e => choose(e.target.value)}>
        <option value="">Add new {kind}</option>{entries.map(x => <option key={x.id} value={x.id}>
          {x.name}{x.active ? '' : ' (inactive)'}</option>)}</select></Field>
      <Field label="Name"><input required minLength={2} maxLength={kind === 'category' ? 80 : 120}
        value={name} onChange={e => setName(e.target.value)} /></Field>
      {kind === 'supplier' && <Field label="Contact (optional)"><input maxLength={160}
        value={contact} onChange={e => setContact(e.target.value)} /></Field>}
      <Field label="Status"><select value={active ? 'active' : 'inactive'}
        onChange={e => setActive(e.target.value === 'active')}>
        <option value="active">Active</option><option value="inactive">Inactive</option></select></Field>
      {common.preview && <p className="inv-hint">Design preview is read-only.</p>}
      {error && <p className="inv-error" role="alert">{error}</p>}
      <div className="inv-form-actions"><Button type="button" variant="secondary" onClick={() => common.onOpenChange(false)}>Cancel</Button>
        <Button type="submit" disabled={busy || common.preview}>{busy ? 'Saving…' : 'Save'}</Button></div>
    </form>
  </Modal>
}

export type StockAction = 'receive' | 'opening' | 'waste' | 'adjust' | 'request_adjust'
function manilaToday() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila',
    year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
}
export function StockDialog({ action, materials, selectedId, options, ...common }: Common & {
  action: StockAction; materials: Material[]; selectedId: string | null; options: InventoryOptions; manager: boolean
}) {
  const [materialId, setMaterialId] = useState('')
  const [materialSearch, setMaterialSearch] = useState('')
  const deferredSearch = useDeferredValue(materialSearch)
  const [choices, setChoices] = useState<Material[]>(materials)
  const [unit, setUnit] = useState('')
  const [quantity, setQuantity] = useState('')
  const [rejected, setRejected] = useState('0')
  const [supplierId, setSupplierId] = useState('')
  const [reference, setReference] = useState('')
  const [reason, setReason] = useState('')
  const [jobId, setJobId] = useState('')
  const [linkedJobs, setLinkedJobs] = useState<{ id: string; reference: string }[]>([])
  const [notes, setNotes] = useState('')
  const [unitCost, setUnitCost] = useState('')
  const [receivingDate, setReceivingDate] = useState(manilaToday)
  const [requestId, setRequestId] = useState(() => crypto.randomUUID())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const material = [...materials, ...choices].find(x => x.id === materialId)
  useEffect(() => {
    const selected = materials.find(x => x.id === selectedId)
    setMaterialId(selected?.id ?? ''); setUnit(selected?.unit ?? ''); setMaterialSearch('')
    setQuantity(''); setRejected('0'); setSupplierId(selected?.supplier_id ?? '')
    setReference(''); setReason(''); setJobId(''); setLinkedJobs([]); setNotes(''); setUnitCost('')
    setReceivingDate(manilaToday())
    setRequestId(crypto.randomUUID()); setError('')
  }, [action, selectedId, common.open]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!common.open) return
    let cancelled = false
    const task = common.preview ? Promise.resolve(previewMaterials.filter(x =>
      [x.name, x.code, x.specification].join(' ').toLowerCase().includes(deferredSearch.toLowerCase())))
      : listMaterials({ search: deferredSearch, active: 'active' }, 0).then(result => result.materials)
    task.then(result => { if (!cancelled) setChoices(result) })
      .catch(cause => { if (!cancelled) setError(cause instanceof Error ? cause.message : 'Materials could not load.') })
    return () => { cancelled = true }
  }, [common.open, common.preview, deferredSearch])
  useEffect(() => {
    if (!common.open || action !== 'waste' || !materialId) return
    let cancelled = false
    const task = common.preview ? Promise.resolve(previewDetails(materialId)) : getMaterial(materialId)
    task.then(value => { if (!cancelled) setLinkedJobs(value.jobs) })
      .catch(cause => { if (!cancelled) setError(cause instanceof Error ? cause.message
        : 'Linked jobs could not load.') })
    return () => { cancelled = true }
  }, [common.open, common.preview, action, materialId])
  function change(setter: (value: string) => void, value: string) {
    setter(value); setRequestId(crypto.randomUUID())
  }
  function chooseMaterial(id: string) {
    change(setMaterialId, id); setUnit([...materials, ...choices].find(x => x.id === id)?.unit ?? '')
  }
  async function submit(event: FormEvent) {
    event.preventDefault(); if (common.preview || !material) return
    setBusy(true); setError('')
    const data: Record<string, unknown> = { unit, reference, notes }
    if (action === 'receive') Object.assign(data, { accepted: Number(quantity), rejected: Number(rejected),
      supplier_id: supplierId, unit_cost: unitCost, receiving_date: receivingDate })
    if (action === 'opening' || action === 'waste') Object.assign(data, { quantity: Number(quantity), reason })
    if (action === 'waste') data.job_id = jobId
    if (action === 'adjust') Object.assign(data, { counted: Number(quantity), expected_on_hand: material.on_hand, reason: notes })
    try {
      if (action === 'request_adjust') await requestAdjustment(requestId, materialId, Number(quantity), unit, notes)
      else await recordStock(requestId, action, materialId, data)
      await common.onSaved(); common.onOpenChange(false) }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Stock could not be recorded.') }
    finally { setBusy(false) }
  }
  const title = { receive: 'Receive stock', opening: 'Record opening balance',
    waste: 'Record wastage', adjust: 'Adjust physical stock',
    request_adjust: 'Request stock adjustment' }[action]
  return <Modal {...common} title={title} description="The confirmed operation updates the stock ledger and physical balance together.">
    <form className="inv-form" onSubmit={event => void submit(event)}>
      <Field label="Find material"><input value={materialSearch} onChange={e => setMaterialSearch(e.target.value)}
        placeholder="Search name or code" /></Field>
      <Field label="Material"><select required value={materialId} onChange={e => chooseMaterial(e.target.value)}>
        <option value="">Select material</option>{[...new Map([...materials.filter(x => x.id === materialId), ...choices]
          .filter(x => x.active).map(x => [x.id, x])).values()].map(x =>
          <option key={x.id} value={x.id}>{x.name} · {x.code || 'No code'}</option>)}</select></Field>
      {material && <p className="inv-hint">On hand: {stockNumber(material.on_hand)} {material.unit} ·
        Reserved: {stockNumber(material.reserved)} {material.unit} ·
        Available: {stockNumber(material.available)} {material.unit}</p>}
      <div className="inv-form-grid">
        <Field label={action === 'receive' ? 'Accepted quantity' : action === 'adjust' || action === 'request_adjust' ? 'Counted physical quantity' : 'Quantity'}>
          <input required type="number" min={action === 'receive' || action === 'adjust' || action === 'request_adjust' ? '0' : '0.0001'}
            step="any" value={quantity} onChange={e => change(setQuantity, e.target.value)} /></Field>
        <Field label="Unit"><select required value={unit} onChange={e => change(setUnit, e.target.value)}>
          <option value="">Select unit</option>{stockUnits.map(value => <option key={value} value={value}>{value}</option>)}
          {['ft', 'm'].includes(material?.unit ?? '') && <><option value="in">in</option><option value="cm">cm</option></>}
        </select></Field>
        {action === 'receive' && <>
          <Field label="Rejected / defective quantity"><input required type="number" min={0} step="any"
            value={rejected} onChange={e => change(setRejected, e.target.value)} /></Field>
          <Field label="Supplier"><select value={supplierId} onChange={e => change(setSupplierId, e.target.value)}>
            <option value="">Not specified</option>{options.suppliers.filter(x => x.active).map(x =>
              <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>
          <Field label="Receiving date"><input required type="date" value={receivingDate}
            onChange={e => change(setReceivingDate, e.target.value)} /></Field>
          {common.manager && <Field label="Unit cost (PHP)"><input type="number" min={0} step="0.01"
            value={unitCost} onChange={e => change(setUnitCost, e.target.value)} /></Field>}
        </>}
        <Field label="Reference (optional)"><input maxLength={100} value={reference}
          onChange={e => change(setReference, e.target.value)} /></Field>
        {action === 'waste' &&
          <Field label="Reason"><select required={action === 'waste'} value={reason}
            onChange={e => change(setReason, e.target.value)}>
            <option value="">{action === 'waste' ? 'Select reason' : 'Enter reason below'}</option>
            {action === 'waste' && ['Printing Error', 'Damaged Material', 'Incorrect Design',
              'Cutting Waste', 'Equipment Malfunction', 'Other'].map(x => <option key={x}>{x}</option>)}
          </select></Field>}
        {action === 'waste' && <Field label="Related print job (optional)"><select value={jobId}
          onChange={e => change(setJobId, e.target.value)}>
          <option value="">No linked job</option>{linkedJobs.map(job =>
            <option key={job.id} value={job.id}>{job.reference}</option>)}</select></Field>}
      </div>
      {(action === 'adjust' || action === 'request_adjust') && <p className="inv-hint">
        {action === 'adjust' ? 'The current physical balance is checked again before saving.'
          : 'A Manager must approve this count before stock changes.'} Counts cannot fall below reserved stock.</p>}
      <Field label={action === 'adjust' || action === 'request_adjust' ? 'Adjustment reason' : 'Notes (optional)'}>
        <textarea required={action === 'adjust' || action === 'request_adjust'} rows={2} maxLength={2000} value={notes}
          onChange={e => change(setNotes, e.target.value)} /></Field>
      {common.preview && <p className="inv-hint">Design preview is read-only. No stock action will be saved.</p>}
      {error && <p className="inv-error" role="alert">{error}</p>}
      <div className="inv-form-actions"><Button type="button" variant="secondary" onClick={() => common.onOpenChange(false)}>Cancel</Button>
        <Button type="submit" disabled={busy || common.preview || !material}>{busy ? 'Recording…' : title}</Button></div>
    </form>
  </Modal>
}

export function RequirementDialog({ material, options, requirements, ...common }: Common & {
  material: Material; options: InventoryOptions; requirements: {
    variant_id: string; formula_kind: string; per_item: number; per_sq_ft: number; waste_percent: number
  }[]
}) {
  const [variantId, setVariantId] = useState('')
  const [formula, setFormula] = useState('legacy')
  const [perItem, setPerItem] = useState('')
  const [perArea, setPerArea] = useState('')
  const [waste, setWaste] = useState('0')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  function chooseVariant(id: string) {
    setVariantId(id)
    const existing = requirements.find(x => x.variant_id === id)
    setFormula(existing?.formula_kind ?? 'legacy')
    setPerItem(existing ? String(existing.per_item) : '')
    setPerArea(existing ? String(existing.per_sq_ft) : '')
    setWaste(existing ? String(existing.waste_percent) : '0')
  }
  async function submit(event: FormEvent) {
    event.preventDefault(); if (common.preview) return
    setBusy(true); setError('')
    try { await saveRequirement(variantId, material.id, { formula_kind: formula,
      per_item: Number(perItem || 0), per_sq_ft: Number(perArea || 0), waste_percent: Number(waste) })
      await common.onSaved(); common.onOpenChange(false) }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Service material rule could not be saved.') }
    finally { setBusy(false) }
  }
  return <Modal {...common} title="Service material requirement"
    description={`Configure how ${material.name} is estimated for a service variant.`}>
    <form className="inv-form" onSubmit={event => void submit(event)}>
      <Field label="Service variant"><select required value={variantId} onChange={e => chooseVariant(e.target.value)}>
        <option value="">Select variant</option>{options.variants.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>
      <Field label="Calculation"><select value={formula} onChange={e => setFormula(e.target.value)}>
        <option value="legacy">Per item / per square foot</option>
        {material.width_ft && ['ft', 'm'].includes(material.unit) &&
          <option value="roll_length">Roll length from artwork dimensions</option>}</select></Field>
      {formula === 'roll_length' ? <p className="inv-hint">Roll width: {stockNumber(material.width_ft ?? 0)} ft.
        The server chooses a feasible cut orientation and reserves estimated roll length.</p>
        : <div className="inv-form-grid">
          <Field label={`Quantity per item (${material.unit})`}><input type="number" min={0} step="any"
            value={perItem} onChange={e => setPerItem(e.target.value)} /></Field>
          <Field label={`Quantity per sq ft (${material.unit})`}><input type="number" min={0} step="any"
            value={perArea} onChange={e => setPerArea(e.target.value)} /></Field></div>}
      <Field label="Estimated waste %"><input required type="number" min={0} max={100} step="any"
        value={waste} onChange={e => setWaste(e.target.value)} /></Field>
      {common.preview && <p className="inv-hint">Design preview is read-only.</p>}
      {error && <p className="inv-error" role="alert">{error}</p>}
      <div className="inv-form-actions"><Button type="button" variant="secondary" onClick={() => common.onOpenChange(false)}>Cancel</Button>
        <Button type="submit" disabled={busy || common.preview || !variantId}>{busy ? 'Saving…' : 'Save Rule'}</Button></div>
    </form>
  </Modal>
}
