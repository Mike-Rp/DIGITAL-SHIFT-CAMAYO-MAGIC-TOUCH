import type { InventoryFilters, Material, StockStatus } from './inventoryApi'

export const stockUnits = ['ft', 'm', 'ml', 'l', 'sheets', 'pieces', 'g', 'kg'] as const
export const movementNames: Record<string, string> = {
  opening: 'Opening balance', replenish: 'Stock received', reserve: 'Reserved for job',
  release: 'Reservation released', consume: 'Production consumption',
  reprint_consume: 'Reprint consumption', waste: 'Wastage',
  adjustment_in: 'Stock adjustment in', adjustment_out: 'Stock adjustment out',
}
/** Classify usable stock from physical on-hand quantity minus active reservations. */
export function stockStatus(onHand: number, reserved: number, threshold: number): StockStatus {
  const available = onHand - reserved
  return available <= 0 ? 'out' : available <= threshold ? 'low' : 'available'
}
export function stockStatusLabel(status: StockStatus): string {
  return status === 'out' ? 'Out of Stock' : status === 'low' ? 'Low Stock' : 'Available'
}
export function stockNumber(value: number): string {
  return new Intl.NumberFormat('en-PH', { maximumFractionDigits: 4 }).format(value)
}
export function stockDate(value: string): string {
  return new Intl.DateTimeFormat('en-PH', { dateStyle: 'medium', timeStyle: 'short',
    timeZone: 'Asia/Manila' }).format(new Date(value))
}
export function filterPreviewMaterials(materials: Material[], filters: InventoryFilters, page: number): { total: number; materials: Material[]; summary: { tracked: number; low: number; out: number } } {
  const search = filters.search?.trim().toLowerCase()
  const base = materials.filter(m => (!search || [m.name, m.code, m.specification,
    m.category_name, m.supplier_name].join(' ').toLowerCase().includes(search))
    && (!filters.category_id || m.category_id === filters.category_id)
    && (!filters.supplier_id || m.supplier_id === filters.supplier_id))
  const summaryBase = base.filter(m => m.active)
  const filtered = base.filter(m => (!filters.active || filters.active === 'active' ? m.active
    : filters.active === 'inactive' ? !m.active : true)
    && (!filters.status || filters.status === 'all' || m.stock_status === filters.status))
  const sorted = [...filtered].sort((a, b) => filters.sort === 'available'
    ? a.available - b.available || a.name.localeCompare(b.name)
    : filters.sort === 'status' ? ['out', 'low', 'available'].indexOf(a.stock_status)
      - ['out', 'low', 'available'].indexOf(b.stock_status) || a.name.localeCompare(b.name)
    : filters.sort === 'updated' ? b.updated_at.localeCompare(a.updated_at)
    : a.name.localeCompare(b.name))
  return { total: sorted.length, materials: sorted.slice(page * 25, page * 25 + 25),
    summary: { tracked: summaryBase.length, low: summaryBase.filter(m => m.stock_status === 'low').length,
      out: summaryBase.filter(m => m.stock_status === 'out').length } }
}
