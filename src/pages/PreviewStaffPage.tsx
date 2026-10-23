import { UsersRound } from 'lucide-react'
import { EmptyState } from '../components/ui/States'
import { PageHeading } from '../components/ui/PageHeading'

export function PreviewStaffPage() {
  return <div className="page-content"><PageHeading eyebrow="MANAGEMENT" title="Staff & Roles" description="Review team access and manage employee permissions." /><section className="panel panel-spacious"><EmptyState title="No team members in preview" description="Staff accounts and access controls appear here after setup." icon={UsersRound} /></section></div>
}
