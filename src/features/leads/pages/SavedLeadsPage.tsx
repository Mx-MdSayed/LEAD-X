import { Link } from 'react-router-dom'
import { PageHeader } from '@/components/common/PageHeader'
import { LeadStatusBadge } from '@/components/common/StatusBadge'
import { Card, CardBody, EmptyState } from '@/components/ui'
import { useAuth } from '@/hooks/useAuth'
import { seedData } from '@/data/seed'

export function SavedLeadsPage() {
  const { session } = useAuth()
  const leads = seedData.leads.filter(
    (l) => l.tenantId === session?.tenant.id && l.isSaved,
  )

  return (
    <div>
      <PageHeader
        title="Saved leads"
        description="Bookmarked prospects for follow-up and export."
      />
      {leads.length === 0 ? (
        <EmptyState title="No saved leads" description="Save leads from the lead feed to collect them here." />
      ) : (
        <div className="space-y-3">
          {leads.map((lead) => (
            <Card key={lead.id}>
              <CardBody className="flex items-center justify-between gap-3">
                <div>
                  <Link to={`/app/leads/${lead.id}`} className="font-semibold text-ink-900 hover:text-brand-700">
                    {lead.businessName || lead.companyName}
                  </Link>
                  <p className="text-sm text-ink-500">
                    {[lead.city, lead.state].filter(Boolean).join(', ')}
                  </p>
                </div>
                <LeadStatusBadge status={lead.status} />
              </CardBody>
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}
