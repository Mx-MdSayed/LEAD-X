import { Link } from 'react-router-dom'
import { PageHeader } from '@/components/common/PageHeader'
import { LeadStatusBadge } from '@/components/common/StatusBadge'
import { Badge, Button, Card, CardBody, EmptyState, Input } from '@/components/ui'
import { useAuth } from '@/hooks/useAuth'
import { seedData } from '@/data/seed'

export function LeadsPage() {
  const { session, activeBusiness } = useAuth()
  const leads = seedData.leads.filter((l) => {
    if (l.tenantId !== session?.tenant.id) return false
    if (activeBusiness) return l.businessId === activeBusiness.id
    return true
  })

  return (
    <div>
      <PageHeader
        title="Leads"
        description="Daily lead feed foundation. Pagination, filters, and exports come next."
        actions={
          <Button variant="outline" disabled>
            Export (soon)
          </Button>
        }
      />
      <Card className="mb-4">
        <CardBody className="grid gap-3 sm:grid-cols-[1fr_auto]">
          <Input placeholder="Search leads…" aria-label="Search leads" disabled />
          <Button variant="secondary" disabled>
            Filters
          </Button>
        </CardBody>
      </Card>

      {leads.length === 0 ? (
        <EmptyState
          title="Your verified leads will appear here."
          description="Activate a campaign to begin discovery. LeadX never fabricates leads to hit a quota."
        />
      ) : (
        <>
          {/* Desktop table */}
          <Card className="hidden md:block">
            <CardBody className="overflow-x-auto p-0">
              <table className="min-w-full text-left text-sm">
                <thead className="border-b border-ink-100 bg-ink-50/80 text-ink-500">
                  <tr>
                    <th className="px-4 py-3 font-medium">Company</th>
                    <th className="px-4 py-3 font-medium">Contact</th>
                    <th className="px-4 py-3 font-medium">Location</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium">Quality</th>
                  </tr>
                </thead>
                <tbody>
                  {leads.map((lead) => {
                    const score = seedData.leadScores.find((s) => s.leadId === lead.id)
                    return (
                      <tr key={lead.id} className="border-b border-ink-50">
                        <td className="px-4 py-3">
                          <Link
                            to={`/app/leads/${lead.id}`}
                            className="font-medium text-ink-900 hover:text-brand-700"
                          >
                            {lead.companyName}
                          </Link>
                          {lead.isMock ? (
                            <Badge className="ml-2" tone="warning">
                              mock
                            </Badge>
                          ) : null}
                        </td>
                        <td className="px-4 py-3 text-ink-600">
                          {lead.contactName ?? lead.email ?? lead.phone ?? '—'}
                        </td>
                        <td className="px-4 py-3 text-ink-600">
                          {[lead.city, lead.state].filter(Boolean).join(', ') || '—'}
                        </td>
                        <td className="px-4 py-3">
                          <LeadStatusBadge status={lead.status} />
                        </td>
                        <td className="px-4 py-3 text-ink-700">
                          {score?.overallQualityScore != null
                            ? `${score.overallQualityScore}/100`
                            : '—'}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </CardBody>
          </Card>

          {/* Mobile cards */}
          <div className="space-y-3 md:hidden">
            {leads.map((lead) => (
              <Card key={lead.id}>
                <CardBody>
                  <Link to={`/app/leads/${lead.id}`} className="font-semibold text-ink-900">
                    {lead.companyName}
                  </Link>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <LeadStatusBadge status={lead.status} />
                    {lead.isMock ? <Badge tone="warning">mock</Badge> : null}
                  </div>
                  <p className="mt-2 text-sm text-ink-500">
                    {[lead.city, lead.state].filter(Boolean).join(', ') || 'No location'}
                  </p>
                </CardBody>
              </Card>
            ))}
          </div>
        </>
      )}
    </div>
  )
}
