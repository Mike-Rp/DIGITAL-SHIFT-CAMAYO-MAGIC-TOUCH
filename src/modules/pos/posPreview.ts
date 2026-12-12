import type { CatalogService, PosItemInput, PosQuote, PosQuoteLine } from './posTypes'

const demoDate = '2026-01-01T00:00:00.000Z'
const categories = [
  { id: 'large-format', name: 'Large Format', active: true, sort_order: 1, created_at: demoDate },
  { id: 'documents', name: 'Documents', active: true, sort_order: 2, created_at: demoDate },
  { id: 'photography', name: 'Photography', active: true, sort_order: 3, created_at: demoDate },
  { id: 'personalized', name: 'Personalized', active: true, sort_order: 4, created_at: demoDate },
]

// Demonstration fixtures are used only under /preview. They never reach Supabase.
export const previewCatalog: CatalogService[] = [
  { id: 'demo-tarpaulin', name: 'Tarpaulin Printing', category_id: 'large-format', category: categories[0],
    kind: 'area', active: true, requires_print_job: true, requires_inventory: true, requires_artwork: false, requires_quality_check: true, materialReady: true,
    min_quantity: 1, max_quantity: 10000, created_at: demoDate, updated_at: demoDate,
    variants: [{ id: 'demo-tarpaulin-standard', service_id: 'demo-tarpaulin', name: 'Standard', rate: 65, rate_unit: 'sq_ft', min_area_sq_ft: null, max_area_sq_ft: null, active: true }],
    finishings: [{ id: 'demo-tarpaulin-eyelets', service_id: 'demo-tarpaulin', name: 'Eyelets', rate: 12, rate_unit: 'each', active: true }] },
  { id: 'demo-xerox', name: 'Xerox / Photocopying', category_id: 'documents', category: categories[1],
    kind: 'quick', active: true, requires_print_job: false, requires_inventory: true, requires_artwork: false, requires_quality_check: true, materialReady: true,
    min_quantity: 1, max_quantity: 10000, created_at: demoDate, updated_at: demoDate,
    variants: [{ id: 'demo-xerox-a4', service_id: 'demo-xerox', name: 'A4 black & white', rate: 3, rate_unit: 'each', min_area_sq_ft: null, max_area_sq_ft: null, active: true }], finishings: [] },
  { id: 'demo-photo', name: 'Photo Printing', category_id: 'photography', category: categories[2],
    kind: 'quick', active: true, requires_print_job: false, requires_inventory: true, requires_artwork: false, requires_quality_check: true, materialReady: true,
    min_quantity: 1, max_quantity: 10000, created_at: demoDate, updated_at: demoDate,
    variants: [
      { id: 'demo-photo-4x6', service_id: 'demo-photo', name: '4 × 6 in', rate: 20, rate_unit: 'each', min_area_sq_ft: null, max_area_sq_ft: null, active: true },
      { id: 'demo-photo-5x7', service_id: 'demo-photo', name: '5 × 7 in', rate: 35, rate_unit: 'each', min_area_sq_ft: null, max_area_sq_ft: null, active: true },
    ], finishings: [] },
  { id: 'demo-dtf', name: 'DTF / Personalized Printing', category_id: 'personalized', category: categories[3],
    kind: 'custom', active: true, requires_print_job: true, requires_inventory: true, requires_artwork: false, requires_quality_check: true, materialReady: true,
    min_quantity: 1, max_quantity: 10000, created_at: demoDate, updated_at: demoDate,
    variants: [{ id: 'demo-dtf-standard', service_id: 'demo-dtf', name: 'Standard transfer', rate: 250, rate_unit: 'each', min_area_sq_ft: null, max_area_sq_ft: null, active: true }], finishings: [] },
]

export function areaInSquareFeet(width: number, height: number, unit: 'ft' | 'in' | 'cm' | 'm'): number {
  const feet = { ft: 1, in: 1 / 12, cm: 1 / 30.48, m: 1 / 0.3048 }[unit]
  return Math.round(width * feet * height * feet * 10000) / 10000
}

/** Quote local demonstration fixtures only; live checkout is recalculated by PostgreSQL. */
export function previewQuote(items: PosItemInput[], discount = 0): PosQuote {
  const lines = items.map((item): PosQuoteLine => {
    const service = previewCatalog.find(s => s.variants.some(v => v.id === item.variant_id))
    if (!service) throw new Error('Service is unavailable in preview.')
    const variant = service.variants.find(v => v.id === item.variant_id)!
    const finishing = service.finishings.find(f => f.id === item.finishing_id)
    const area = item.width && item.height && item.dimension_unit
      ? areaInSquareFeet(item.width, item.height, item.dimension_unit) : null
    if ((service.kind === 'area' || variant.rate_unit === 'sq_ft') && (!area || area <= 0)) {
      throw new Error('Enter positive width and height.')
    }
    if (!Number.isInteger(item.quantity) || item.quantity < service.min_quantity || item.quantity > service.max_quantity) {
      throw new Error('Enter a valid quantity.')
    }
    const unitAmount = variant.rate * (variant.rate_unit === 'sq_ft' ? area! : 1)
      + (finishing ? finishing.rate * (finishing.rate_unit === 'sq_ft' ? area! : 1) : 0)
    return { service_id: service.id, variant_id: variant.id, service_name: service.name,
      variant_name: variant.name, kind: service.kind, requires_print_job: service.requires_print_job,
      requires_inventory: service.requires_inventory, quantity: item.quantity, width: item.width ?? null,
      height: item.height ?? null, dimension_unit: item.dimension_unit ?? null, area_sq_ft: area,
      rate: variant.rate, rate_unit: variant.rate_unit, finishing_name: finishing?.name ?? null,
      finishing_rate: finishing?.rate ?? 0, unit_amount: Math.round(unitAmount * 100) / 100,
      line_total: Math.round(unitAmount * item.quantity * 100) / 100,
      specifications: item.specifications ?? {}, artwork_path: item.artwork_path ?? null,
      requested_for: item.requested_for ?? null }
  })
  const subtotal = Math.round(lines.reduce((sum, line) => sum + line.line_total, 0) * 100) / 100
  return { items: lines, subtotal, discount, total: Math.max(0, subtotal - discount) }
}

