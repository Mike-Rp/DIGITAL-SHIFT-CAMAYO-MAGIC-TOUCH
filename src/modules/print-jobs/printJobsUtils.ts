export type ProductionStatus = 'awaiting_artwork' | 'awaiting_approval' | 'queued'
  | 'in_production' | 'quality_check' | 'ready_for_pickup' | 'released'
  | 'on_hold' | 'needs_revision' | 'cancelled' | 'completed'

export const statusLabel: Record<ProductionStatus, string> = {
  awaiting_artwork: 'Awaiting Artwork', awaiting_approval: 'Awaiting Approval',
  queued: 'Queued', in_production: 'In Production', quality_check: 'Quality Check',
  ready_for_pickup: 'Ready for Pickup', released: 'Released', on_hold: 'On Hold',
  needs_revision: 'Needs Revision', cancelled: 'Cancelled', completed: 'Completed',
}

/** Compute lateness without turning released, completed, or cancelled jobs overdue. */
export function isOverdue(status: ProductionStatus, due: string | null, now = new Date()): boolean {
  return !!due && !['released', 'completed', 'cancelled'].includes(status)
    && new Date(due).getTime() < now.getTime()
}

const manilaOffset = 8 * 60 * 60 * 1000
function partsInManila(now: Date): { year: number; month: number; day: number } {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Manila',
    year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now)
  const value = (type: string) => Number(parts.find(part => part.type === type)?.value)
  return { year: value('year'), month: value('month'), day: value('day') }
}
function manilaMidnight(year: number, month: number, day: number): Date {
  return new Date(Date.UTC(year, month - 1, day) - manilaOffset)
}

export function dueRange(period: string, now = new Date(), customFrom = '', customTo = ''): { from: string; to: string } | null {
  const { year, month, day } = partsInManila(now)
  const today = manilaMidnight(year, month, day)
  const oneDay = 86_400_000
  if (period === 'today') return { from: today.toISOString(), to: new Date(today.getTime() + oneDay).toISOString() }
  if (period === 'yesterday') return { from: new Date(today.getTime() - oneDay).toISOString(), to: today.toISOString() }
  if (period === 'week') {
    const weekday = (new Date(Date.UTC(year, month - 1, day)).getUTCDay() + 6) % 7
    const from = new Date(today.getTime() - weekday * oneDay)
    return { from: from.toISOString(), to: new Date(from.getTime() + 7 * oneDay).toISOString() }
  }
  if (period === 'month') return { from: manilaMidnight(year, month, 1).toISOString(),
    to: manilaMidnight(year, month + 1, 1).toISOString() }
  if (period === 'custom' && /^\d{4}-\d{2}-\d{2}$/.test(customFrom) && /^\d{4}-\d{2}-\d{2}$/.test(customTo)) {
    const [fy, fm, fd] = customFrom.split('-').map(Number)
    const [ty, tm, td] = customTo.split('-').map(Number)
    return { from: manilaMidnight(fy, fm, fd).toISOString(),
      to: new Date(manilaMidnight(ty, tm, td).getTime() + oneDay).toISOString() }
  }
  return null
}

export function formatDue(value: string | null): string {
  return value ? new Intl.DateTimeFormat('en-PH', {
    timeZone: 'Asia/Manila', dateStyle: 'medium', timeStyle: 'short',
  }).format(new Date(value)) : 'No deadline'
}

export function summarizeSpecifications(item: {
  variant_name: string; width: number | null; height: number | null;
  dimension_unit: string | null; specifications: unknown
}): string {
  const specs = item.specifications && typeof item.specifications === 'object'
    ? item.specifications as Record<string, unknown> : {}
  return [item.variant_name, item.width && item.height
    ? `${item.width} × ${item.height} ${item.dimension_unit ?? ''}`.trim() : null,
  typeof specs.details === 'string' ? specs.details : null].filter(Boolean).join(' · ')
}
