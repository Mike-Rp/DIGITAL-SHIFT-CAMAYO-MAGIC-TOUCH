import { supabase } from '../../lib/supabase'
import type { Database, Json } from '../../types/database'
import { signedPrivateUrl, uploadPrivateFile } from '../pos/posApi'
import type { ProductionStatus } from './printJobsUtils'

export type Equipment = Database['public']['Tables']['production_equipment']['Row']
export type JobRecord = Database['public']['Tables']['print_jobs']['Row']
export type OrderItemRecord = Database['public']['Tables']['order_items']['Row']
export type StaffOption = { id: string; name: string }
export type ServiceOption = { id: string; name: string }
export type PrintJobRow = {
  id: string; reference: string; order_id: string; order_item_id: string
  order_reference: string; customer_name: string | null; payment_status: string
  service_id: string; service_name: string; variant_name: string; quantity: number
  width: number | null; height: number | null; dimension_unit: string | null
  specifications: Json; status: ProductionStatus; priority: 'normal' | 'rush'
  requested_for: string | null; created_at: string; updated_at: string
  assigned_to: string | null; assigned_name: string | null
  equipment_id: string | null; equipment_name: string | null; overdue: boolean
}
export type PrintJobSummary = {
  queued: number; in_production: number; ready_for_pickup: number; overdue: number
  all: number; quality_check: number; completed: number
}
export type JobList = { jobs: PrintJobRow[]; total: number; summary: PrintJobSummary }
export type Artwork = Database['public']['Tables']['print_job_artworks']['Row']
export type JobMaterial = { id: string; name: string; unit: string
  estimated: number; reserved: number; consumed: number; waste: number }
export type JobActivity = { id: number; action: string; details: Record<string, unknown>
  created_at: string; actor_name: string }
export type JobDetails = {
  job: JobRecord
  order: { id: string; reference: string; customer_name: string | null; customer_phone: string | null
    customer_email: string | null; instructions: string | null; payment_status: string
    total: number; confirmed_paid: number }
  item: OrderItemRecord
  assigned_name: string | null; equipment_name: string | null; released_name: string | null
  artworks: Artwork[]; materials: JobMaterial[]; activity: JobActivity[]
  quality_checks: Database['public']['Tables']['print_job_quality_checks']['Row'][]
  reprints: Database['public']['Tables']['print_job_reprints']['Row'][]
}
export type JobFilters = {
  search?: string; status?: string; priority?: string; assigned_to?: string
  service_id?: string; equipment_id?: string; due_from?: string; due_to?: string
  overdue?: boolean; sort?: string
}

function client(): NonNullable<typeof supabase> {
  if (!supabase) throw new Error('Supabase is not configured.')
  return supabase
}

export async function listPrintJobs(filters: JobFilters, page: number): Promise<JobList> {
  const { data, error } = await client().rpc('list_print_jobs', {
    p_filters: filters as Json, p_limit: 25, p_offset: page * 25,
  })
  if (error) throw new Error(error.message)
  return data as unknown as JobList
}

export async function getPrintJobDetails(jobId: string): Promise<JobDetails> {
  const { data, error } = await client().rpc('get_print_job_details', { p_job_id: jobId })
  if (error) throw new Error(error.message)
  return data as unknown as JobDetails
}

export async function loadPrintJobOptions(): Promise<{ staff: StaffOption[]; services: ServiceOption[]; equipment: Equipment[] }> {
  const db = client()
  const [staff, services, equipment] = await Promise.all([
    db.rpc('list_print_job_staff'), db.rpc('list_print_job_services'),
    db.from('production_equipment').select('*').order('name').limit(200),
  ])
  const error = staff.error ?? services.error ?? equipment.error
  if (error) throw new Error(error.message)
  return { staff: staff.data as unknown as StaffOption[],
    services: services.data as unknown as ServiceOption[],
    equipment: equipment.data as Equipment[] }
}

export async function managePrintJob(jobId: string, action: string, data: Record<string, unknown> = {}): Promise<JobDetails> {
  const result = await client().rpc('manage_print_job', {
    p_job_id: jobId, p_action: action, p_data: data as Json,
  })
  if (result.error) throw new Error(result.error.message)
  return result.data as unknown as JobDetails
}

export async function configureEquipment(input: { id?: string; name: string
  status: Equipment['status']; notes: string }): Promise<void> {
  const { error } = await client().rpc('configure_print_equipment', {
    p_id: (input.id ?? null) as string, p_name: input.name, p_status: input.status, p_notes: input.notes,
  })
  if (error) throw new Error(error.message)
}

export async function attachJobArtwork(jobId: string, userId: string, file: File): Promise<JobDetails> {
  const path = await uploadPrivateFile('digitalshift-artwork', userId, file)
  return managePrintJob(jobId, 'attach_artwork', { path, file_name: file.name })
}

export async function artworkSignedUrl(path: string): Promise<string> {
  return signedPrivateUrl('digitalshift-artwork', path)
}
