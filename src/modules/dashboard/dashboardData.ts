export type DashboardRange = '7d' | '30d' | '6m'
export type QueueStatus = 'awaiting_approval' | 'queued' | 'in_production' | 'ready_for_pickup'

export type DashboardSnapshot = {
  available: boolean
  salesToday: number | null
  ordersToday: number | null
  activePrintJobs: number | null
  outstandingPayments: number | null
  services: { name: string; quantity: number }[]
  queue: { status: QueueStatus; count: number; overdue?: number }[]
  lowStockCount: number | null
  sales: Record<DashboardRange, { label: string; current: number; previous: number }[]>
  sources: Record<DashboardRange, { name: string; count: number }[]>
  orderCount: Record<DashboardRange, number | null>
}

const noSales = { '7d': [], '30d': [], '6m': [] }
const noSources = { '7d': [], '30d': [], '6m': [] }

// The connected Phase 01 database has identity/permission tables only. This boundary
// must be replaced with authorized order, payment, print-job, and stock queries when
// those operational tables and their RLS policies are introduced.
export function getLiveDashboardSnapshot(): DashboardSnapshot {
  return {
    available: false,
    salesToday: null,
    ordersToday: null,
    activePrintJobs: null,
    outstandingPayments: null,
    services: [],
    queue: [],
    lowStockCount: null,
    sales: noSales,
    sources: noSources,
    orderCount: { '7d': null, '30d': null, '6m': null },
  }
}

export const queueLabels: Record<QueueStatus, string> = {
  awaiting_approval: 'Awaiting Approval',
  queued: 'Queued for Printing',
  in_production: 'In Production',
  ready_for_pickup: 'Ready for Pickup',
}

export function formatPeso(value: number, compact = false): string {
  return new Intl.NumberFormat('en-PH', {
    style: 'currency', currency: 'PHP', maximumFractionDigits: 0,
    notation: compact ? 'compact' : 'standard',
  }).format(value)
}
