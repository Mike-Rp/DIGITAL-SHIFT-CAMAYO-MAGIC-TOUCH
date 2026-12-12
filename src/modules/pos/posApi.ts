import { supabase } from '../../lib/supabase'
import type { Database } from '../../types/database'
import type { CatalogService, Category, Customer, CustomerInput, Finishing, MaterialRequirement, PaymentInput, PosItemInput, PosQuote, Service, Variant } from './posTypes'

function client(): NonNullable<typeof supabase> {
  if (!supabase) throw new Error('Supabase is not configured.')
  return supabase
}

export async function loadCatalog(): Promise<CatalogService[]> {
  const db = client()
  const [categories, services, variants, finishings, requirements] = await Promise.all([
    db.from('service_categories').select('*').eq('active', true).order('sort_order').limit(100),
    db.from('services').select('*').eq('active', true).order('name').limit(500),
    db.from('service_variants').select('*').eq('active', true).order('name').limit(2000),
    db.from('service_finishings').select('*').eq('active', true).order('name').limit(1000),
    db.from('material_requirements').select('*').limit(5000),
  ])
  const error = categories.error ?? services.error ?? variants.error ?? finishings.error ?? requirements.error
  if (error) throw new Error(error.message)
  const categoryMap = new Map((categories.data as Category[]).map(c => [c.id, c]))
  const readyVariants = new Set((requirements.data as MaterialRequirement[]).map(r => r.variant_id))
  return (services.data as Service[]).flatMap(service => {
    const category = categoryMap.get(service.category_id)
    if (!category) return []
    const serviceVariants = (variants.data as Variant[]).filter(v => v.service_id === service.id)
    if (!serviceVariants.length) return []
    return [{ ...service, category, variants: serviceVariants,
      finishings: (finishings.data as Finishing[]).filter(f => f.service_id === service.id),
      materialReady: !service.requires_inventory || serviceVariants.every(v => readyVariants.has(v.id)) }]
  })
}

export async function quoteCart(items: PosItemInput[], discount: number): Promise<PosQuote> {
  const { data, error } = await client().rpc('quote_pos_cart', { p_items: items, p_discount: discount })
  if (error) throw new Error(error.message)
  return data as unknown as PosQuote
}

export async function submitOrder(args: {
  requestId: string; action: 'draft' | 'sale' | 'job'; items: PosItemInput[]
  customer: CustomerInput; payment: PaymentInput; discount: number; expectedTotal: number; draftId?: string
}): Promise<{ id: string; reference: string; status: string; total: number; replayed: boolean }> {
  const params = {
    p_request_id: args.requestId, p_action: args.action, p_items: args.items,
    p_customer: args.customer, p_payment: args.payment, p_discount: args.discount,
    p_expected_total: args.expectedTotal,
  }
  const { data, error } = args.draftId && args.action !== 'draft'
    ? await client().rpc('submit_pos_draft', { ...params, p_draft_id: args.draftId })
    : await client().rpc('submit_pos_order', params)
  if (error) throw new Error(error.message)
  return data as { id: string; reference: string; status: string; total: number; replayed: boolean }
}

export async function searchCustomers(term: string): Promise<Customer[]> {
  const safe = term.replace(/[%_,()]/g, '').trim()
  if (safe.length < 2) return []
  const { data, error } = await client().from('customers').select('*')
    .or(`name.ilike.%${safe}%,phone.ilike.%${safe}%`).limit(8)
  if (error) throw new Error(error.message)
  return data as Customer[]
}

export async function uploadPrivateFile(bucket: 'digitalshift-artwork' | 'digitalshift-payment-proofs', userId: string, file: File): Promise<string> {
  if (bucket === 'digitalshift-artwork' && (file.size < 1 || file.size > 25 * 1024 * 1024
    || !['image/png', 'image/jpeg', 'image/webp', 'application/pdf'].includes(file.type))) {
    throw new Error('Artwork must be a PNG, JPEG, WebP, or PDF up to 25 MB.')
  }
  const ext = file.name.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '') || 'bin'
  const path = `${userId}/${crypto.randomUUID()}.${ext}`
  const { error } = await client().storage.from(bucket).upload(path, file, { upsert: false, contentType: file.type || undefined })
  if (error) throw new Error(error.message)
  return path
}

export async function createService(args: {
  category: string; name: string; kind: Service['kind']; variant: string; rate: number
  rateUnit: Variant['rate_unit']; requiresInventory: boolean; requiresPrintJob: boolean
  requiresArtwork: boolean; requiresQualityCheck: boolean
}): Promise<void> {
  const { error } = await client().rpc('create_pos_service_with_rules', {
    p_category: args.category, p_name: args.name, p_kind: args.kind, p_variant: args.variant,
    p_rate: args.rate, p_rate_unit: args.rateUnit, p_requires_inventory: args.requiresInventory,
    p_requires_print_job: args.requiresPrintJob,
    p_requires_artwork: args.requiresArtwork, p_requires_quality_check: args.requiresQualityCheck,
  })
  if (error) throw new Error(error.message)
}

export async function configureMaterial(args: {
  variantId: string; name: string; unit: string; openingStock: number; perItem: number
  perSqFt: number; wastePercent: number
}): Promise<void> {
  const { error } = await client().rpc('configure_pos_material', {
    p_variant_id: args.variantId, p_name: args.name, p_unit: args.unit,
    p_opening_stock: args.openingStock, p_per_item: args.perItem,
    p_per_sq_ft: args.perSqFt, p_waste_percent: args.wastePercent,
  })
  if (error) throw new Error(error.message)
}

export async function addCatalogOption(args: {
  serviceId: string; name: string; optionType: 'variant' | 'finishing'; rate: number; rateUnit: Variant['rate_unit']
}): Promise<void> {
  const { error } = await client().rpc('add_pos_catalog_option', {
    p_service_id: args.serviceId, p_name: args.name, p_option_type: args.optionType,
    p_rate: args.rate, p_rate_unit: args.rateUnit,
  })
  if (error) throw new Error(error.message)
}

export type SavedOrder = Database['public']['Tables']['orders']['Row']
export type SavedPayment = Database['public']['Tables']['payments']['Row']
export type SavedJob = Database['public']['Tables']['print_jobs']['Row']
export type SavedOrderItem = Database['public']['Tables']['order_items']['Row']

export async function loadDraftItems(orderId: string): Promise<SavedOrderItem[]> {
  const { data, error } = await client().from('order_items').select('*').eq('order_id', orderId).order('created_at')
  if (error) throw new Error(error.message)
  return data as SavedOrderItem[]
}

export async function loadOrderFollowup(): Promise<{ orders: SavedOrder[]; payments: SavedPayment[]; jobs: SavedJob[] }> {
  const db = client()
  const [orders, payments, jobs] = await Promise.all([
    db.from('orders').select('*').order('created_at', { ascending: false }).limit(30),
    db.from('payments').select('*').eq('status', 'pending').order('created_at', { ascending: false }).limit(30),
    db.from('print_jobs').select('*').in('status', ['awaiting_artwork', 'awaiting_approval', 'queued', 'in_production',
      'quality_check', 'ready_for_pickup', 'on_hold', 'needs_revision'])
      .order('created_at', { ascending: false }).limit(30),
  ])
  const error = orders.error ?? payments.error ?? jobs.error
  if (error) throw new Error(error.message)
  return { orders: orders.data as SavedOrder[], payments: payments.data as SavedPayment[], jobs: jobs.data as SavedJob[] }
}

export async function addOrderPayment(orderId: string, payment: Exclude<PaymentInput, null>): Promise<void> {
  const { error } = await client().rpc('add_pos_payment', { p_order_id: orderId, p_payment: payment })
  if (error) throw new Error(error.message)
}

export async function verifyBankPayment(paymentId: string): Promise<void> {
  const { error } = await client().rpc('verify_pos_bank_payment', { p_payment_id: paymentId })
  if (error) throw new Error(error.message)
}

export async function rejectBankPayment(paymentId: string, reason: string): Promise<void> {
  const { error } = await client().rpc('reject_pos_bank_payment', { p_payment_id: paymentId, p_reason: reason })
  if (error) throw new Error(error.message)
}

export async function signedPrivateUrl(bucket: 'digitalshift-artwork' | 'digitalshift-payment-proofs', path: string): Promise<string> {
  const { data, error } = await client().storage.from(bucket).createSignedUrl(path, 60)
  if (error) throw new Error(error.message)
  return data.signedUrl
}
