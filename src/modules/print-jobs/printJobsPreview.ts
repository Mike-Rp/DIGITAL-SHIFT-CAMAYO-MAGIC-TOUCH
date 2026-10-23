import type { JobDetails, JobFilters, JobList, PrintJobRow, StaffOption, ServiceOption, Equipment, JobRecord, OrderItemRecord } from './printJobsApi'
import { isOverdue } from './printJobsUtils'

const day = 86_400_000
const date = (days: number) => new Date(Date.now() + days * day).toISOString()
const demo = (id: number, value: Omit<PrintJobRow, 'id' | 'reference' | 'order_id' | 'order_item_id'
  | 'order_reference' | 'created_at' | 'updated_at' | 'overdue'>): PrintJobRow => ({
  ...value, id: `demo-job-${id}`, reference: `JOB-${String(id).padStart(6, '0')}`,
  order_id: `demo-order-${id}`, order_item_id: `demo-item-${id}`,
  order_reference: `DS-DEMO-${String(id).padStart(4, '0')}`,
  created_at: date(-4 + id / 10), updated_at: date(-1 + id / 10),
  overdue: isOverdue(value.status, value.requested_for),
})

// Local design fixtures only. No preview action writes to Supabase.
export const previewJobs: PrintJobRow[] = [
  demo(1, { customer_name: 'Sample walk-in customer', service_id: 'tarpaulin', service_name: 'Tarpaulin Printing',
    variant_name: 'Standard', quantity: 2, width: 3, height: 5, dimension_unit: 'ft',
    specifications: { details: 'Eyelets on corners' }, status: 'queued', priority: 'rush',
    requested_for: date(-1), assigned_to: null, assigned_name: null, equipment_id: 'wide-printer',
    equipment_name: 'Large Format Printer', payment_status: 'partially_paid' }),
  demo(2, { customer_name: 'Sample photo customer', service_id: 'photo', service_name: 'Photo Printing',
    variant_name: '4 × 6 in', quantity: 20, width: null, height: null, dimension_unit: null,
    specifications: {}, status: 'in_production', priority: 'normal',
    requested_for: date(0.5), assigned_to: 'demo-employee', assigned_name: 'Sample employee',
    equipment_id: 'photo-printer', equipment_name: 'Photo Printer', payment_status: 'paid' }),
  demo(3, { customer_name: 'Sample apparel customer', service_id: 'dtf', service_name: 'DTF Printing',
    variant_name: 'Standard transfer', quantity: 12, width: null, height: null, dimension_unit: null,
    specifications: { details: 'Front print' }, status: 'quality_check', priority: 'normal',
    requested_for: date(1), assigned_to: 'demo-employee', assigned_name: 'Sample employee',
    equipment_id: 'dtf-printer', equipment_name: 'DTF Printer', payment_status: 'paid' }),
  demo(4, { customer_name: 'Sample pickup customer', service_id: 'stickers', service_name: 'Customized Stickers',
    variant_name: 'Vinyl', quantity: 100, width: null, height: null, dimension_unit: null,
    specifications: {}, status: 'ready_for_pickup', priority: 'normal',
    requested_for: date(0.5), assigned_to: 'demo-employee', assigned_name: 'Sample employee',
    equipment_id: null, equipment_name: null, payment_status: 'paid' }),
  demo(5, { customer_name: 'Sample signage customer', service_id: 'signage', service_name: 'Signage',
    variant_name: 'Sintra board', quantity: 1, width: 2, height: 3, dimension_unit: 'ft',
    specifications: {}, status: 'awaiting_artwork', priority: 'normal',
    requested_for: date(3), assigned_to: null, assigned_name: null,
    equipment_id: null, equipment_name: null, payment_status: 'unpaid' }),
]

export const previewStaff: StaffOption[] = [{ id: 'demo-employee', name: 'Sample employee' }]
export const previewServices: ServiceOption[] = [...new Map(previewJobs.map(job =>
  [job.service_id, { id: job.service_id, name: job.service_name }])).values()]
export const previewEquipment = [
  { id: 'wide-printer', name: 'Large Format Printer', status: 'operational' },
  { id: 'photo-printer', name: 'Photo Printer', status: 'operational' },
  { id: 'dtf-printer', name: 'DTF Printer', status: 'operational' },
] as Equipment[]

export function listPreviewJobs(filters: JobFilters, page: number): JobList {
  const base = previewJobs.map(job => ({ ...job, overdue: isOverdue(job.status, job.requested_for) }))
    .filter(job => (!filters.search || [job.reference, job.id, job.order_reference,
      job.customer_name, job.service_name].join(' ').toLowerCase().includes(filters.search.toLowerCase()))
      && (!filters.priority || job.priority === filters.priority)
      && (!filters.assigned_to || (filters.assigned_to === 'unassigned' ? !job.assigned_to : job.assigned_to === filters.assigned_to))
      && (!filters.service_id || job.service_id === filters.service_id)
      && (!filters.equipment_id || job.equipment_id === filters.equipment_id)
      && (!filters.due_from || !!job.requested_for && job.requested_for >= filters.due_from)
      && (!filters.due_to || !!job.requested_for && job.requested_for < filters.due_to))
  const summary = { queued: base.filter(j => j.status === 'queued').length,
    in_production: base.filter(j => j.status === 'in_production').length,
    ready_for_pickup: base.filter(j => j.status === 'ready_for_pickup').length,
    overdue: base.filter(j => j.overdue).length, all: base.length,
    quality_check: base.filter(j => j.status === 'quality_check').length,
    completed: base.filter(j => ['released', 'completed'].includes(j.status)).length }
  const filtered = base.filter(job => (!filters.status || filters.status === 'all'
    || (filters.status === 'completed' ? ['released', 'completed'].includes(job.status) : job.status === filters.status))
    && (!filters.overdue || job.overdue))
  filtered.sort((a, b) => {
    if (filters.sort === 'created') return b.created_at.localeCompare(a.created_at)
    if (filters.sort === 'updated') return b.updated_at.localeCompare(a.updated_at)
    if (filters.sort === 'priority') return Number(b.priority === 'rush') - Number(a.priority === 'rush')
    if (!filters.sort || filters.sort === 'queue') {
      const difference = Number(b.overdue) - Number(a.overdue)
        || Number(b.priority === 'rush') - Number(a.priority === 'rush')
      if (difference) return difference
    }
    return (a.requested_for ?? '9999').localeCompare(b.requested_for ?? '9999')
  })
  return { jobs: filtered.slice(page * 25, (page + 1) * 25), total: filtered.length, summary }
}

export function previewDetails(row: PrintJobRow): JobDetails {
  const sampleTotal = row.payment_status === 'paid' ? 2500 : 1800
  const samplePaid = row.payment_status === 'paid' ? sampleTotal : row.payment_status === 'partially_paid' ? 600 : 0
  const job = { id: row.id, reference: row.reference, status: row.status, priority: row.priority,
    requested_for: row.requested_for, assigned_to: row.assigned_to, assigned_at: row.assigned_to ? row.updated_at : null,
    equipment_id: row.equipment_id, order_id: row.order_id, order_item_id: row.order_item_id,
    notes: 'Confirm the customer specifications before production.', created_at: row.created_at,
    updated_at: row.updated_at, artwork_required: row.status === 'awaiting_artwork',
    quality_required: true, hold_from_status: null, production_cycle: 1,
    quality_passed_at: null, released_at: null, released_by: null, recipient_name: null,
    release_notes: null } as JobRecord
  const item = { id: row.order_item_id, order_id: row.order_id, service_id: row.service_id,
    service_name: row.service_name, variant_name: row.variant_name, quantity: row.quantity,
    width: row.width, height: row.height, dimension_unit: row.dimension_unit,
    specifications: row.specifications, artwork_path: null } as OrderItemRecord
  return { job, item, order: { id: row.order_id, reference: row.order_reference,
    customer_name: row.customer_name, customer_phone: 'Demo contact only',
    customer_email: null, instructions: 'Demonstration order instructions.',
    payment_status: row.payment_status, total: sampleTotal, confirmed_paid: samplePaid },
  assigned_name: row.assigned_name, equipment_name: row.equipment_name, released_name: null,
  artworks: [], materials: [], activity: [{ id: 1, action: 'print_job_created',
    details: { to: row.status }, created_at: row.created_at, actor_name: 'Preview' }],
  quality_checks: [], reprints: [] }
}
