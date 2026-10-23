import { useLocation } from 'react-router-dom'
import { EmptyState } from '../components/ui/States'
import { PageHeading } from '../components/ui/PageHeading'
import { allNav } from '../routes/navigation'

const details: Record<string, { eyebrow: string; emptyTitle: string; emptyDescription: string }> = {
  '/pos': { eyebrow: 'SALES', emptyTitle: 'Ready for checkout', emptyDescription: 'The point of sale workspace will be added in Phase 02.' },
  '/print-jobs': { eyebrow: 'PRODUCTION', emptyTitle: 'No print jobs yet', emptyDescription: 'Your production queue will appear here when print jobs are available.' },
  '/inventory': { eyebrow: 'STOCK', emptyTitle: 'No inventory items yet', emptyDescription: 'Products and supplies will appear here when inventory is set up.' },
  '/transactions': { eyebrow: 'ACTIVITY', emptyTitle: 'No transactions yet', emptyDescription: 'Sales and payments will appear here when recorded.' },
  '/reports': { eyebrow: 'INSIGHTS', emptyTitle: 'No reports available', emptyDescription: 'Reports will become available when operational data has been recorded.' },
  '/services': { eyebrow: 'CATALOG', emptyTitle: 'No services yet', emptyDescription: 'Service and pricing records will appear here when configured.' },
  '/equipment': { eyebrow: 'ASSETS', emptyTitle: 'No equipment yet', emptyDescription: 'The equipment register will appear here when configured.' },
}

export function ModulePage() {
  const pathname = useLocation().pathname.replace(/^\/preview(?=\/|$)/, '') || '/'
  const item = allNav.find(entry => entry.path === pathname)
  const content = details[pathname]
  if (!item || !content) return null
  return <div className="page-content"><PageHeading eyebrow={content.eyebrow} title={item.label} description={item.description} /><section className="panel panel-spacious"><EmptyState title={content.emptyTitle} description={content.emptyDescription} icon={item.icon} /></section></div>
}
