import type { Database } from '../../types/database'

export type Category = Database['public']['Tables']['service_categories']['Row']
export type Service = Database['public']['Tables']['services']['Row']
export type Variant = Database['public']['Tables']['service_variants']['Row']
export type Finishing = Database['public']['Tables']['service_finishings']['Row']
export type MaterialRequirement = Database['public']['Tables']['material_requirements']['Row']
export type Customer = Database['public']['Tables']['customers']['Row']

export type CatalogService = Service & {
  category: Category
  variants: Variant[]
  finishings: Finishing[]
  materialReady: boolean
}

export type PosItemInput = {
  variant_id: string
  quantity: number
  width?: number
  height?: number
  dimension_unit?: 'ft' | 'in' | 'cm' | 'm'
  finishing_id?: string
  unit_price_override?: number
  specifications?: { details?: string; instructions?: string; price_override?: number; artwork_name?: string }
  artwork_path?: string
  requested_for?: string
}

export type PosQuoteLine = {
  service_id: string
  variant_id: string
  service_name: string
  variant_name: string
  kind: Service['kind']
  requires_print_job: boolean
  requires_inventory: boolean
  quantity: number
  width: number | null
  height: number | null
  dimension_unit: string | null
  area_sq_ft: number | null
  rate: number
  rate_unit: Variant['rate_unit']
  finishing_name: string | null
  finishing_rate: number
  unit_amount: number
  line_total: number
  specifications: { details?: string; instructions?: string; price_override?: number }
  artwork_path: string | null
  requested_for: string | null
}

export type PosQuote = { items: PosQuoteLine[]; subtotal: number; discount: number; total: number }
export type CartItem = { key: string; input: PosItemInput; artwork?: File }
export type PaymentInput = null | {
  method: 'cash' | 'bank_transfer'
  amount: number
  received?: number
  reference?: string
  payment_date?: string
  proof_path?: string
}
export type CustomerInput = {
  id?: string
  name?: string
  phone?: string
  email?: string
  source: Database['public']['Enums']['pos_source']
  instructions?: string
}
