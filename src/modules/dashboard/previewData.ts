import type { DashboardSnapshot } from './dashboardData'

// Local visual fixtures only. These values never reach Supabase or production routes.
export const previewDashboard: DashboardSnapshot = {
  available: true,
  salesToday: 18450,
  ordersToday: 42,
  activePrintJobs: 16,
  outstandingPayments: 6250,
  services: [
    { name: 'Tarpaulin Printing', quantity: 84 },
    { name: 'Xerox / Photocopying', quantity: 62 },
    { name: 'ID & Photo Printing', quantity: 49 },
    { name: 'DTF / Personalized', quantity: 31 },
  ],
  queue: [
    { status: 'awaiting_approval', count: 4 },
    { status: 'queued', count: 6 },
    { status: 'in_production', count: 7, overdue: 2 },
    { status: 'ready_for_pickup', count: 5 },
  ],
  lowStockCount: 3,
  sales: {
    '6m': [
      { label: 'May', current: 44500, previous: 31800 },
      { label: 'Jun', current: 56200, previous: 45900 },
      { label: 'Jul', current: 53700, previous: 41200 },
      { label: 'Aug', current: 71500, previous: 56700 },
      { label: 'Sep', current: 68400, previous: 60500 },
      { label: 'Oct', current: 87200, previous: 63800 },
    ],
    '30d': [
      { label: '1–5', current: 9200, previous: 7400 },
      { label: '6–10', current: 13500, previous: 9800 },
      { label: '11–15', current: 12800, previous: 10300 },
      { label: '16–20', current: 17800, previous: 12200 },
      { label: '21–25', current: 15500, previous: 13600 },
      { label: '26–30', current: 18400, previous: 14200 },
    ],
    '7d': [
      { label: 'Mon', current: 2600, previous: 2200 },
      { label: 'Tue', current: 3200, previous: 2400 },
      { label: 'Wed', current: 2900, previous: 2800 },
      { label: 'Thu', current: 4100, previous: 3100 },
      { label: 'Fri', current: 3800, previous: 3500 },
      { label: 'Sat', current: 5200, previous: 3700 },
      { label: 'Sun', current: 4500, previous: 3000 },
    ],
  },
  sources: {
    '6m': [{ name: 'Walk-in', count: 120 }, { name: 'Messenger', count: 178 }, { name: 'Viber', count: 81 }],
    '30d': [{ name: 'Walk-in', count: 32 }, { name: 'Messenger', count: 49 }, { name: 'Viber', count: 21 }],
    '7d': [{ name: 'Walk-in', count: 9 }, { name: 'Messenger', count: 13 }, { name: 'Viber', count: 6 }],
  },
  orderCount: { '6m': 379, '30d': 102, '7d': 28 },
}
