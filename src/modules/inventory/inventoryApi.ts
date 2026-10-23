import { supabase } from '../../lib/supabase'
import type { Json } from '../../types/database'

export type StockStatus = 'available' | 'low' | 'out'
export type InventoryTab = 'materials' | 'low' | 'movements' | 'receiving'
export type Material = {
  id: string; name: string; code: string | null; category_id: string | null
  category_name: string | null; supplier_id: string | null; supplier_name: string | null
  specification: string | null; description: string | null; notes: string | null
  unit: string; width_ft: number | null; reorder_threshold: number
  on_hand: number; reserved: number; available: number; stock_status: StockStatus
  active: boolean; unit_cost: number | null; created_at: string; updated_at: string
}
export type InventoryFilters = {
  search?: string; category_id?: string; supplier_id?: string; active?: string
  status?: string; sort?: string; movement?: string; material_id?: string
}
export type MaterialList = { total: number; summary: { tracked: number; low: number; out: number }; materials: Material[] }
export type InventoryOption = { id: string; name: string; active: boolean; contact?: string | null }
export type VariantOption = { id: string; name: string; kind: string }
export type InventoryOptions = { categories: InventoryOption[]; suppliers: InventoryOption[]; variants: VariantOption[] }
export type StockMovement = {
  id: string; material_id: string; material_name?: string; material_code?: string
  movement: string; quantity: number; unit?: string; reference: string | null
  display_reference?: string | null; reason: string | null; actor_name?: string | null
  job_reference?: string | null; job_id?: string | null; created_at: string
}
export type Receipt = {
  id: string; material_id: string; material_name: string; material_code: string | null
  supplier_name: string | null; accepted: number; rejected: number; unit: string
  input_unit: string; input_accepted: number; input_rejected: number
  receiving_date: string; reference: string | null; actor_name: string | null
  unit_cost: number | null; created_at: string
}
export type PagedMovements = { total: number; movements: StockMovement[] }
export type PagedReceipts = { total: number; receipts: Receipt[] }
export type MaterialDetails = {
  material: Material
  movements: StockMovement[]
  jobs: { id: string; reference: string; order_reference: string; reserved: number }[]
  requirements: { id: string; variant_id: string; service_name: string
    variant_name: string; formula_kind: string; per_item: number; per_sq_ft: number
    waste_percent: number }[]
}
export type AdjustmentRequest = {
  id: string; material_id: string; expected_on_hand: number; counted_on_hand: number
  reason: string; status: 'pending' | 'approved' | 'rejected'; created_at: string
  reviewed_at: string | null; review_note: string | null
  requested_name: string; reviewed_name: string | null
}
export type MaterialInput = {
  name: string; code: string; category_id: string; supplier_id?: string | null
  specification?: string; description?: string; notes?: string; unit: string
  width_ft?: number | null; reorder_threshold: number; unit_cost?: number | null; active: boolean
}

function client() {
  if (!supabase) throw new Error('Supabase is not configured.')
  return supabase
}
function unwrap<T>(result: { data: unknown; error: { message: string } | null }): T {
  if (result.error) throw new Error(result.error.message)
  return result.data as T
}

export async function loadInventoryOptions(): Promise<InventoryOptions> {
  return unwrap(await client().rpc('inventory_options'))
}
export async function listMaterials(filters: InventoryFilters, page: number): Promise<MaterialList> {
  return unwrap(await client().rpc('list_inventory_materials', {
    p_filters: filters as Json, p_limit: 25, p_offset: page * 25,
  }))
}
export async function listMovements(filters: InventoryFilters, page: number): Promise<PagedMovements> {
  return unwrap(await client().rpc('list_inventory_movements', {
    p_filters: filters as Json, p_limit: 25, p_offset: page * 25,
  }))
}
export async function listReceipts(filters: InventoryFilters, page: number): Promise<PagedReceipts> {
  return unwrap(await client().rpc('list_stock_receipts', {
    p_filters: filters as Json, p_limit: 25, p_offset: page * 25,
  }))
}
export async function getMaterial(id: string): Promise<MaterialDetails> {
  return unwrap(await client().rpc('get_inventory_material', { p_material_id: id }))
}
export async function saveMaterial(id: string | null, input: MaterialInput): Promise<string> {
  return unwrap(await client().rpc('save_inventory_material', { p_id: id as string, p_data: input as unknown as Json }))
}
export async function saveLookup(kind: 'category' | 'supplier', id: string | null,
  input: { name: string; contact?: string; active: boolean }): Promise<string> {
  return unwrap(await client().rpc('manage_inventory_lookup', {
    p_kind: kind, p_id: id as string, p_data: input as Json,
  }))
}
export async function saveRequirement(variantId: string, materialId: string,
  input: { formula_kind: string; per_item: number; per_sq_ft: number; waste_percent: number }): Promise<string> {
  return unwrap(await client().rpc('set_inventory_requirement', {
    p_variant_id: variantId, p_material_id: materialId, p_data: input as Json,
  }))
}
export async function recordStock(requestId: string, action: 'receive' | 'opening' | 'waste' | 'adjust',
  materialId: string, data: Record<string, unknown>): Promise<{ id: string; replayed: boolean }> {
  return unwrap(await client().rpc('record_inventory_stock', {
    p_request_id: requestId, p_action: action, p_material_id: materialId, p_data: data as Json,
  }))
}
export async function requestAdjustment(requestId: string, materialId: string,
  counted: number, unit: string, reason: string): Promise<string> {
  return unwrap(await client().rpc('request_inventory_adjustment', {
    p_request_id: requestId, p_material_id: materialId, p_counted: counted,
    p_unit: unit, p_reason: reason,
  }))
}
export async function listAdjustments(materialId: string): Promise<AdjustmentRequest[]> {
  return unwrap(await client().rpc('list_inventory_adjustments', {
    p_material_id: materialId, p_limit: 20,
  }))
}
export async function reviewAdjustment(id: string, decision: 'approved' | 'rejected',
  note: string): Promise<void> {
  unwrap(await client().rpc('review_inventory_adjustment', {
    p_id: id, p_decision: decision, p_note: note,
  }))
}
