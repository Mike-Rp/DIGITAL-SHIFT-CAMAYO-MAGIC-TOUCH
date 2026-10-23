import { AlertCircle, Inbox, LoaderCircle, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'

export function LoadingState({ label = 'Loading…' }: { label?: string }) {
  return <div className="state-block" role="status"><LoaderCircle className="size-5 animate-spin" aria-hidden="true" /><span>{label}</span></div>
}

export function ErrorState({ message, action }: { message: string; action?: ReactNode }) {
  return <div className="state-block text-red-700 dark:text-red-300" role="alert"><AlertCircle className="size-5" aria-hidden="true" /><span>{message}</span>{action}</div>
}

export function EmptyState({ title, description, icon: Icon = Inbox }: { title: string; description: string; icon?: LucideIcon }) {
  return <div className="empty-state"><div className="empty-icon"><Icon className="size-5" aria-hidden="true" /></div><h3>{title}</h3><p>{description}</p></div>
}
