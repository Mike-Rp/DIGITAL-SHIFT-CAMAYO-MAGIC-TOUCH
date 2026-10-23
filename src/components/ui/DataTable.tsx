import { EmptyState } from './States'
import type { ReactNode } from 'react'

export type Column<T> = { key: string; header: string; render: (row: T) => ReactNode }

export function DataTable<T>({ columns, rows, keyForRow, emptyTitle = 'No records yet', emptyDescription = 'Records will appear here when available.' }: {
  columns: Column<T>[]
  rows: T[]
  keyForRow: (row: T) => string
  emptyTitle?: string
  emptyDescription?: string
}) {
  if (rows.length === 0) return <EmptyState title={emptyTitle} description={emptyDescription} />
  return <div className="table-scroll"><table><thead><tr>{columns.map(column => <th key={column.key} scope="col">{column.header}</th>)}</tr></thead><tbody>{rows.map(row => <tr key={keyForRow(row)}>{columns.map(column => <td key={column.key}>{column.render(row)}</td>)}</tr>)}</tbody></table></div>
}
