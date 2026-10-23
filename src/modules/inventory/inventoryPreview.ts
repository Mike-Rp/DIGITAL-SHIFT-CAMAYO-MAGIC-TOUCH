import type { InventoryOptions, Material, MaterialDetails, StockMovement, Receipt } from './inventoryApi'
import { stockStatus } from './inventoryUtils'

const now = new Date().toISOString()
const material = (id: string, name: string, code: string, category: string, unit: string,
  onHand: number, reserved: number, threshold: number, specification: string, widthFt: number | null = null): Material => ({
  id, name, code, category_id: category, category_name: category,
  supplier_id: null, supplier_name: null, specification, description: null, notes: null,
  unit, width_ft: widthFt, reorder_threshold: threshold, on_hand: onHand, reserved,
  available: onHand - reserved, stock_status: stockStatus(onHand, reserved, threshold),
  active: true, unit_cost: null, created_at: now, updated_at: now,
})

// Local design fixtures only. Preview actions never write to Supabase.
export const previewMaterials: Material[] = [
  material('demo-tarp', 'Tarpaulin Roll', 'DEMO-TARP-5FT', 'Large Format Materials', 'ft', 80, 15, 20, '5 ft roll', 5),
  material('demo-film', 'DTF Film', 'DEMO-DTF-FILM', 'Apparel Printing Materials', 'm', 9, 3, 8, 'A3 film'),
  material('demo-paper', 'Glossy Photo Paper', 'DEMO-PHOTO-A4', 'Photo Materials', 'sheets', 240, 0, 50, 'A4, 230 gsm'),
  material('demo-mugs', 'Blank Ceramic Mug', 'DEMO-MUG-WHT', 'Personalized Product Materials', 'pieces', 0, 0, 10, 'White, 11 oz'),
]
export const previewOptions: InventoryOptions = {
  categories: [...new Set(previewMaterials.map(m => m.category_name!))].map(name => ({
    id: name, name, active: true,
  })),
  suppliers: [], variants: [{ id: 'demo-variant', name: 'Tarpaulin Printing · Standard', kind: 'area' }],
}
export const previewMovements: StockMovement[] = [
  { id: 'demo-m1', material_id: 'demo-tarp', material_name: 'Tarpaulin Roll',
    material_code: 'DEMO-TARP-5FT', movement: 'reserve', quantity: 15, unit: 'ft',
    reference: 'DEMO-JOB-001', reason: null, actor_name: 'Sample employee', created_at: now },
  { id: 'demo-m2', material_id: 'demo-paper', material_name: 'Glossy Photo Paper',
    material_code: 'DEMO-PHOTO-A4', movement: 'replenish', quantity: 100, unit: 'sheets',
    reference: 'DEMO-DEL-001', reason: 'Accepted delivery', actor_name: 'Sample employee', created_at: now },
]
export const previewReceipts: Receipt[] = [
  { id: 'demo-r1', material_id: 'demo-paper', material_name: 'Glossy Photo Paper',
    material_code: 'DEMO-PHOTO-A4', supplier_name: null, accepted: 100, rejected: 5,
    unit: 'sheets', input_unit: 'sheets', input_accepted: 100, input_rejected: 5,
    receiving_date: now.slice(0, 10), reference: 'DEMO-DEL-001',
    actor_name: 'Sample employee', unit_cost: null, created_at: now },
]
export function previewDetails(id: string): MaterialDetails {
  const selected = previewMaterials.find(m => m.id === id)
  if (!selected) throw new Error('Sample material not found.')
  return { material: selected, movements: previewMovements.filter(m => m.material_id === id),
    jobs: id === 'demo-tarp' ? [{ id: 'demo-job', reference: 'DEMO-JOB-001',
      order_reference: 'DEMO-ORD-001', reserved: 15 }] : [],
    requirements: id === 'demo-tarp' ? [{ id: 'demo-rule', variant_id: 'demo-variant',
      service_name: 'Tarpaulin Printing', variant_name: 'Standard', formula_kind: 'roll_length',
      per_item: 0, per_sq_ft: 0, waste_percent: 5 }] : [] }
}
