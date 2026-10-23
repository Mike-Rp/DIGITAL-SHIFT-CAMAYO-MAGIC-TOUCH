import { Boxes, ChevronDown, ClipboardList, PackagePlus, Plus, RotateCcw, Search, SlidersHorizontal } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useAuth } from '../../auth/useAuth'
import { Button } from '../../components/ui/Button'
import { ErrorState, LoadingState } from '../../components/ui/States'
import { getMaterial, listMaterials, listMovements, listReceipts, loadInventoryOptions,
  type InventoryFilters, type InventoryOptions, type InventoryTab,
  type Material, type MaterialDetails, type MaterialList, type PagedMovements, type PagedReceipts } from './inventoryApi'
import { InventoryDrawer } from './InventoryDrawer'
import { LookupDialog, MaterialDialog, RequirementDialog, StockDialog, type StockAction } from './InventoryDialogs'
import { previewDetails, previewMaterials, previewMovements, previewOptions, previewReceipts } from './inventoryPreview'
import { filterPreviewMaterials, movementNames, stockDate, stockNumber, stockStatusLabel } from './inventoryUtils'
import './inventory.css'

const emptyList: MaterialList = { total: 0, materials: [], summary: { tracked: 0, low: 0, out: 0 } }
const emptyMovements: PagedMovements = { total: 0, movements: [] }
const emptyReceipts: PagedReceipts = { total: 0, receipts: [] }
const emptyOptions: InventoryOptions = { categories: [], suppliers: [], variants: [] }
const tabs: { id: InventoryTab; label: string }[] = [
  { id: 'materials', label: 'All Materials' }, { id: 'low', label: 'Low Stock' },
  { id: 'movements', label: 'Stock Movements' }, { id: 'receiving', label: 'Receiving' },
]

export function InventoryPage({ mode }: { mode: 'live' | 'preview' }) {
  return mode === 'preview' ? <InventoryWorkspace preview manager /> : <LiveInventoryPage />
}
function LiveInventoryPage() {
  const { role } = useAuth()
  return <InventoryWorkspace preview={false} manager={role === 'manager'} />
}
function InventoryWorkspace({ preview, manager }: { preview: boolean; manager: boolean }) {
  const [tab, setTab] = useState<InventoryTab>('materials')
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('')
  const [supplier, setSupplier] = useState('')
  const [status, setStatus] = useState('')
  const [active, setActive] = useState('active')
  const [sort, setSort] = useState('name')
  const [movement, setMovement] = useState('')
  const [page, setPage] = useState(0)
  const [options, setOptions] = useState<InventoryOptions>(preview ? previewOptions : emptyOptions)
  const [list, setList] = useState<MaterialList>(emptyList)
  const [movements, setMovements] = useState<PagedMovements>(emptyMovements)
  const [receipts, setReceipts] = useState<PagedReceipts>(emptyReceipts)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [details, setDetails] = useState<MaterialDetails | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [detailError, setDetailError] = useState('')
  const [materialDialog, setMaterialDialog] = useState(false)
  const [editingMaterial, setEditingMaterial] = useState<Material | null>(null)
  const [lookupKind, setLookupKind] = useState<'category' | 'supplier' | null>(null)
  const [stockAction, setStockAction] = useState<StockAction | null>(null)
  const [stockMaterialId, setStockMaterialId] = useState<string | null>(null)
  const [heldMaterial, setHeldMaterial] = useState<Material | null>(null)
  const [heldRequirements, setHeldRequirements] = useState<MaterialDetails['requirements']>([])
  const [requirementDialog, setRequirementDialog] = useState(false)
  const [revision, setRevision] = useState(0)
  const filters = useMemo<InventoryFilters>(() => ({
    search: search.trim(), category_id: category, supplier_id: supplier, active,
    status: tab === 'low' ? 'low' : status, sort, movement,
  }), [search, category, supplier, active, status, sort, movement, tab])

  useEffect(() => {
    if (preview) return
    let cancelled = false
    loadInventoryOptions().then(value => { if (!cancelled) setOptions(value) })
      .catch(cause => { if (!cancelled) setError(cause instanceof Error ? cause.message : 'Inventory options could not load.') })
    return () => { cancelled = true }
  }, [preview, revision])
  useEffect(() => {
    let cancelled = false
    setLoading(true); setError('')
    const task = preview ? Promise.resolve({
      list: filterPreviewMaterials(previewMaterials, filters, tab === 'materials' || tab === 'low' ? page : 0),
      movements: { total: previewMovements.length,
        movements: previewMovements.filter(x => !filters.search ||
          [x.material_name, x.material_code, x.reference].join(' ').toLowerCase().includes(filters.search.toLowerCase()))
          .filter(x => !filters.movement || x.movement === filters.movement).slice(page * 25, page * 25 + 25) },
      receipts: { total: previewReceipts.length, receipts: previewReceipts.filter(x => !filters.search ||
        [x.material_name, x.material_code, x.reference].join(' ').toLowerCase().includes(filters.search.toLowerCase()))
        .slice(page * 25, page * 25 + 25) },
    }) : Promise.all([
      listMaterials({ ...filters, status: tab === 'low' ? 'low' : tab === 'materials' ? status : '' },
        tab === 'materials' || tab === 'low' ? page : 0),
      tab === 'movements' ? listMovements(filters, page) : Promise.resolve(emptyMovements),
      tab === 'receiving' ? listReceipts(filters, page) : Promise.resolve(emptyReceipts),
    ]).then(([loadedList, loadedMovements, loadedReceipts]) => ({
      list: loadedList, movements: loadedMovements, receipts: loadedReceipts,
    }))
    task.then(result => { if (!cancelled) {
      setList(result.list); setMovements(result.movements); setReceipts(result.receipts)
    } }).catch(cause => { if (!cancelled) setError(cause instanceof Error ? cause.message
      : 'Inventory could not load.') }).finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [preview, filters, tab, page, revision, status])
  useEffect(() => {
    if (!selectedId) { setDetails(null); return }
    let cancelled = false
    setDetailLoading(true); setDetailError('')
    const task = preview ? Promise.resolve(previewDetails(selectedId)) : getMaterial(selectedId)
    task.then(value => { if (!cancelled) setDetails(value) })
      .catch(cause => { if (!cancelled) setDetailError(cause instanceof Error ? cause.message
        : 'Material details could not load.') })
      .finally(() => { if (!cancelled) setDetailLoading(false) })
    return () => { cancelled = true }
  }, [selectedId, preview, revision])
  const refresh = useCallback(async () => { setRevision(x => x + 1); setNotice('Inventory saved successfully.') }, [])
  function changeFilter(setter: (value: string) => void, value: string) { setter(value); setPage(0) }
  function changeTab(value: InventoryTab) { setTab(value); setPage(0) }
  function reset() {
    setSearch(''); setCategory(''); setSupplier(''); setStatus('')
    setActive('active'); setSort('name'); setMovement(''); setPage(0)
  }
  function openStock(action: StockAction, materialId: string | null = null) {
    setHeldMaterial(details?.material ?? list.materials.find(x => x.id === materialId) ?? null)
    setSelectedId(null); setStockMaterialId(materialId); setStockAction(action)
  }
  function openEdit() {
    if (!details) return
    setEditingMaterial(details.material); setSelectedId(null); setMaterialDialog(true)
  }
  function openRule() { setHeldMaterial(details?.material ?? null); setHeldRequirements(details?.requirements ?? [])
    setSelectedId(null); setRequirementDialog(true) }
  const total = tab === 'movements' ? movements.total : tab === 'receiving' ? receipts.total : list.total
  const selectedMaterial = heldMaterial
  return <div className="inv-page">
    <div className="inv-page-head"><div><h1>Inventory</h1>
      <p>Manage printing materials and stock levels.</p></div>
      <div className="inv-head-actions">
        {manager && <button className="inv-text-button" type="button" onClick={() => setLookupKind('category')}>Categories</button>}
        {manager && <button className="inv-text-button" type="button" onClick={() => setLookupKind('supplier')}>Suppliers</button>}
        <Button variant="secondary" disabled={preview} onClick={() => openStock('receive')}><PackagePlus size={17} /> Record Stock</Button>
        {manager && <Button onClick={() => { setEditingMaterial(null); setMaterialDialog(true) }}><Plus size={17} /> Add Material</Button>}
      </div>
    </div>
    {preview && <p className="inv-preview-note" role="status">Design preview · Sample stock is local and read-only. Live inventory is shown after sign in.</p>}
    {notice && <div className="inv-notice" role="status">{notice}<button type="button" aria-label="Dismiss message" onClick={() => setNotice('')}><XIcon /></button></div>}
    <div className="inv-summary">
      {[{ label: 'Tracked Materials', value: list.summary.tracked, icon: Boxes, target: 'materials' as InventoryTab },
        { label: 'Low Stock', value: list.summary.low, icon: SlidersHorizontal, target: 'low' as InventoryTab },
        { label: 'Out of Stock', value: list.summary.out, icon: PackagePlus, target: 'materials' as InventoryTab }].map((card, index) =>
        <button type="button" key={card.label} className={`inv-summary-card ${index === 1 && tab === 'low'
          || index === 2 && status === 'out' ? 'active' : ''}`}
          onClick={() => { setActive('active')
            if (index === 2) { setStatus('out'); changeTab('materials') }
            else { setStatus(''); changeTab(card.target) } }}>
          <span><card.icon size={17} />{card.label}</span><strong>{loading ? '—' : card.value}</strong>
        </button>)}
    </div>
    <section className="inv-panel" aria-label="Inventory workspace">
      <div className="inv-toolbar">
        <label className="inv-search"><Search size={17} /><span className="sr-only">Search inventory</span>
          <input value={search} onChange={e => changeFilter(setSearch, e.target.value)}
            placeholder={tab === 'movements' ? 'Search materials or references…' : 'Search materials, codes, suppliers…'} /></label>
        {(tab === 'materials' || tab === 'low') && <>
          <Select label="Category" value={category} onChange={value => changeFilter(setCategory, value)}
            choices={[{ value: '', label: 'All categories' }, ...options.categories.map(x => ({ value: x.id, label: x.name }))]} />
          <Select label="Supplier" value={supplier} onChange={value => changeFilter(setSupplier, value)}
            choices={[{ value: '', label: 'All suppliers' }, ...options.suppliers.map(x => ({ value: x.id, label: x.name }))]} />
          {tab === 'materials' && <Select label="Stock status" value={status} onChange={value => changeFilter(setStatus, value)}
            choices={[{ value: '', label: 'All stock' }, { value: 'available', label: 'Available' },
              { value: 'low', label: 'Low Stock' }, { value: 'out', label: 'Out of Stock' }]} />}
          <Select label="Material activity" value={active} onChange={value => changeFilter(setActive, value)}
            choices={[{ value: 'active', label: 'Active' }, { value: 'inactive', label: 'Inactive' },
              { value: 'all', label: 'All activity' }]} />
          <Select label="Sort materials" value={sort} onChange={value => changeFilter(setSort, value)}
            choices={[{ value: 'name', label: 'Name' }, { value: 'available', label: 'Available quantity' },
              { value: 'status', label: 'Stock status' }, { value: 'updated', label: 'Recently updated' }]} />
        </>}
        {tab === 'movements' && <Select label="Movement type" value={movement}
          onChange={value => changeFilter(setMovement, value)}
          choices={[{ value: '', label: 'All movements' }, ...Object.entries(movementNames)
            .map(([value, label]) => ({ value, label }))]} />}
        <button className="inv-reset" type="button" onClick={reset}><RotateCcw size={15} /> Reset Filters</button>
      </div>
      <div className="inv-tabs" role="tablist" aria-label="Inventory views">{tabs.map(item =>
        <button key={item.id} role="tab" aria-selected={tab === item.id}
          className={tab === item.id ? 'active' : ''} type="button" onClick={() => changeTab(item.id)}>
          {item.label}</button>)}</div>
      {loading ? <LoadingState label="Loading inventory…" /> : error ? <ErrorState message={error}
        action={<Button variant="secondary" onClick={() => setRevision(x => x + 1)}>Retry</Button>} />
        : tab === 'movements' ? <MovementView rows={movements.movements} preview={preview} />
          : tab === 'receiving' ? <ReceivingView rows={receipts.receipts} />
            : <MaterialView rows={list.materials} manager={manager} preview={preview}
              open={setSelectedId} openAdd={() => { setEditingMaterial(null); setMaterialDialog(true) }}
              openStock={openStock} />}
      {!loading && !error && total > 25 && <div className="inv-pagination">
        <span>Showing {page * 25 + 1}–{Math.min((page + 1) * 25, total)} of {total}</span>
        <div><Button variant="secondary" disabled={page === 0} onClick={() => setPage(x => x - 1)}>Previous</Button>
          <Button variant="secondary" disabled={(page + 1) * 25 >= total} onClick={() => setPage(x => x + 1)}>Next</Button></div>
      </div>}
    </section>
    <InventoryDrawer open={!!selectedId} onOpenChange={value => { if (!value) setSelectedId(null) }}
      details={details} loading={detailLoading} error={detailError} manager={manager} preview={preview}
      onEdit={openEdit} onStock={action => openStock(action, details?.material.id)}
      onRule={openRule} onRefresh={refresh} />
    <MaterialDialog open={materialDialog} onOpenChange={setMaterialDialog}
      onSaved={refresh} preview={preview} material={editingMaterial} options={options} />
    {lookupKind && <LookupDialog open onOpenChange={value => { if (!value) setLookupKind(null) }}
      onSaved={refresh} preview={preview} kind={lookupKind} options={options} />}
    {stockAction && <StockDialog open onOpenChange={value => { if (!value) setStockAction(null) }}
      onSaved={refresh} preview={preview} manager={manager} action={stockAction}
      materials={heldMaterial && !list.materials.some(x => x.id === heldMaterial.id)
        ? [heldMaterial, ...list.materials] : list.materials}
      selectedId={stockMaterialId} options={options} />}
    {requirementDialog && selectedMaterial && <RequirementDialog open
      onOpenChange={setRequirementDialog} onSaved={refresh} preview={preview}
      material={selectedMaterial} requirements={heldRequirements} options={options} />}
  </div>
}
function XIcon() { return <span aria-hidden="true">×</span> }
function Select({ label, value, onChange, choices }: {
  label: string; value: string; onChange: (value: string) => void
  choices: { value: string; label: string }[]
}) {
  return <label className="inv-select"><span className="sr-only">{label}</span>
    <select value={value} onChange={e => onChange(e.target.value)}>{choices.map(x =>
      <option key={x.value} value={x.value}>{x.label}</option>)}</select><ChevronDown size={15} /></label>
}
function MaterialView({ rows, manager, preview, open, openAdd, openStock }: {
  rows: Material[]; manager: boolean; preview: boolean; open: (id: string) => void
  openAdd: () => void; openStock: (action: StockAction, id: string) => void
}) {
  if (!rows.length) return <div className="inv-empty"><Boxes size={25} /><h2>No materials yet</h2>
    <p>Add your printing materials to start tracking stock and usage.</p>
    {manager && <Button onClick={openAdd}><Plus size={16} /> Add Material</Button>}
    {!manager && !preview && <span>Ask a Manager to configure materials.</span>}</div>
  return <><div className="inv-mobile-list">{rows.map(row =>
    <article className="inv-mobile-card" key={row.id}>
      <div className="inv-mobile-card-head"><button type="button" className="inv-material-link" onClick={() => open(row.id)}>
        <strong>{row.name}</strong><span>{row.code || 'No code'}{row.specification ? ` · ${row.specification}` : ''}</span>
      </button><span className={`inv-badge ${row.stock_status}`}>{stockStatusLabel(row.stock_status)}</span></div>
      <p>{row.category_name || 'Uncategorized'}{!row.active ? ' · Inactive' : ''}</p>
      <dl><div><dt>On hand</dt><dd>{stockNumber(row.on_hand)} {row.unit}</dd></div>
        <div><dt>Reserved</dt><dd>{stockNumber(row.reserved)} {row.unit}</dd></div>
        <div><dt>Available</dt><dd>{stockNumber(row.available)} {row.unit}</dd></div></dl>
      <div className="inv-row-actions"><button type="button" onClick={() => open(row.id)}>View Details</button>
        {!preview && row.active && <button type="button" onClick={() => openStock('receive', row.id)}>Record Stock</button>}</div>
    </article>)}</div><div className="inv-table-wrap"><table className="inv-table"><thead><tr>
    <th>Material</th><th>Category</th><th>On Hand</th><th>Reserved</th>
    <th>Available</th><th>Unit</th><th>Stock Status</th><th>Actions</th>
  </tr></thead><tbody>{rows.map(row => <tr key={row.id}>
    <td><button type="button" className="inv-material-link" onClick={() => open(row.id)}>
      <strong>{row.name}</strong><span>{row.code || 'No code'}{row.specification ? ` · ${row.specification}` : ''}</span></button></td>
    <td>{row.category_name || 'Uncategorized'}</td>
    <td>{stockNumber(row.on_hand)}</td><td>{stockNumber(row.reserved)}</td>
    <td className="inv-available">{stockNumber(row.available)}</td><td>{row.unit}</td>
    <td><span className={`inv-badge ${row.stock_status}`}>{stockStatusLabel(row.stock_status)}</span>
      {!row.active && <span className="inv-badge inactive">Inactive</span>}</td>
    <td><div className="inv-row-actions"><button type="button" onClick={() => open(row.id)}>View Details</button>
      {!preview && row.active && <button type="button" onClick={() => openStock('receive', row.id)}>Record Stock</button>}</div></td>
  </tr>)}</tbody></table></div></>
}
function MovementView({ rows, preview }: { rows: PagedMovements['movements']; preview: boolean }) {
  if (!rows.length) return <div className="inv-empty"><ClipboardList size={25} /><h2>No stock movements yet</h2>
    <p>Receiving, reservations, consumption and adjustments will appear here.</p></div>
  return <><div className="inv-mobile-list">{rows.map(row => <article className="inv-mobile-card" key={row.id}>
    <strong>{movementNames[row.movement] ?? row.movement}</strong><p>{row.material_name || 'Material'} · {stockNumber(row.quantity)} {row.unit || ''}</p>
    <span>{row.display_reference || row.reference || 'No reference'} · {stockDate(row.created_at)}</span>
    <span>{row.actor_name || (preview ? 'Sample employee' : 'Employee')}{row.reason ? ` · ${row.reason}` : ''}</span>
  </article>)}</div><div className="inv-table-wrap"><table className="inv-table"><thead><tr>
    <th>Movement</th><th>Material</th><th>Quantity</th><th>Reference</th><th>Employee</th><th>Date</th>
  </tr></thead><tbody>{rows.map(row => <tr key={row.id}>
    <td><strong>{movementNames[row.movement] ?? row.movement}</strong><span>{row.reason || ''}</span></td>
    <td>{row.material_name || 'Material'}<span>{row.material_code || ''}</span></td>
    <td>{stockNumber(row.quantity)} {row.unit || ''}</td>
    <td>{row.display_reference || row.reference || '—'}</td>
    <td>{row.actor_name || (preview ? 'Sample employee' : 'Employee')}</td><td>{stockDate(row.created_at)}</td>
  </tr>)}</tbody></table></div></>
}
function ReceivingView({ rows }: { rows: PagedReceipts['receipts'] }) {
  if (!rows.length) return <div className="inv-empty"><PackagePlus size={25} /><h2>No receipts yet</h2>
    <p>Accepted and rejected supplier deliveries will appear here.</p></div>
  return <><div className="inv-mobile-list">{rows.map(row => <article className="inv-mobile-card" key={row.id}>
    <strong>{row.material_name}</strong><p>Accepted {stockNumber(row.accepted)} {row.unit} · Rejected {stockNumber(row.rejected)} {row.unit}</p>
    <span>{row.supplier_name || 'No supplier'} · {row.reference || 'No reference'}</span>
    <span>{row.receiving_date} · {row.actor_name || 'Employee'}</span>
  </article>)}</div><div className="inv-table-wrap"><table className="inv-table"><thead><tr>
    <th>Material</th><th>Accepted</th><th>Rejected</th><th>Supplier</th>
    <th>Reference</th><th>Received By</th><th>Date</th>
  </tr></thead><tbody>{rows.map(row => <tr key={row.id}>
    <td><strong>{row.material_name}</strong><span>{row.material_code || ''}</span></td>
    <td>{stockNumber(row.accepted)} {row.unit}</td><td>{stockNumber(row.rejected)} {row.unit}</td>
    <td>{row.supplier_name || '—'}</td><td>{row.reference || '—'}</td>
    <td>{row.actor_name || 'Employee'}</td><td>{row.receiving_date}</td>
  </tr>)}</tbody></table></div></>
}
