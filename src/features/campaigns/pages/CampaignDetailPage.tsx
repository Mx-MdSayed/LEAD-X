import { Link, useParams } from 'react-router-dom'
import { PageHeader } from '@/components/common/PageHeader'
import { CampaignStatusBadge } from '@/components/common/StatusBadge'
import { Badge, Card, CardBody, ErrorState } from '@/components/ui'
import { seedData } from '@/data/seed'

export function CampaignDetailPage() {
  const { campaignId } = useParams()
  const campaign = seedData.campaigns.find((c) => c.id === campaignId)

  if (!campaign) {
    return (
      <ErrorState
        title="Campaign not found"
        message="This campaign does not exist in the current workspace."
        action={
          <Link to="/app/campaigns" className="text-sm font-medium text-brand-700 hover:underline">
            Back to campaigns
          </Link>
        }
      />
    )
  }

  const leads = seedData.leads.filter((l) => l.campaignId === campaign.id)

  return (
    <div>
      <PageHeader
        title={campaign.name}
        description={campaign.naturalLanguageRequirement}
        actions={<CampaignStatusBadge status={campaign.status} />}
      />
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardBody className="space-y-4 text-sm">
            <section>
              <h2 className="mb-2 font-semibold text-ink-900">Targeting</h2>
              <div className="grid gap-2 sm:grid-cols-2">
                <Field label="Industry" value={campaign.targetIndustry ?? '—'} />
                <Field label="Lead type" value={campaign.targetLeadType ?? '—'} />
                <Field label="Product" value={campaign.product ?? '—'} />
                <Field label="Locations" value={campaign.locations.join(', ') || '—'} />
              </div>
            </section>
            <section>
              <h2 className="mb-2 font-semibold text-ink-900">Keywords</h2>
              <div className="flex flex-wrap gap-2">
                {campaign.keywords.map((k) => (
                  <Badge key={k} tone="brand">
                    {k}
                  </Badge>
                ))}
              </div>
            </section>
            <section>
              <h2 className="mb-2 font-semibold text-ink-900">Qualification criteria</h2>
              <ul className="list-disc space-y-1 pl-5 text-ink-700">
                {campaign.qualificationCriteria.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
            </section>
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <h2 className="mb-3 font-semibold text-ink-900">Leads in campaign</h2>
            <ul className="space-y-2 text-sm">
              {leads.map((lead) => (
                <li key={lead.id}>
                  <Link to={`/app/leads/${lead.id}`} className="text-brand-700 hover:underline">
                    {lead.companyName}
                  </Link>
                </li>
              ))}
              {leads.length === 0 ? (
                <li className="text-ink-500">No leads yet — discovery jobs come later.</li>
              ) : null}
            </ul>
          </CardBody>
        </Card>
      </div>
    </div>
  )
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-ink-500">{label}</p>
      <p className="font-medium text-ink-900">{value}</p>
    </div>
  )
}
