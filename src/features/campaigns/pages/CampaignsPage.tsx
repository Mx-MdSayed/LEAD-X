import { Link } from 'react-router-dom'
import { PageHeader } from '@/components/common/PageHeader'
import { CampaignStatusBadge } from '@/components/common/StatusBadge'
import { Button, Card, CardBody, EmptyState } from '@/components/ui'
import { useAuth } from '@/hooks/useAuth'
import { seedData } from '@/data/seed'

export function CampaignsPage() {
  const { session, activeBusiness } = useAuth()
  const campaigns = seedData.campaigns.filter((c) => {
    if (c.tenantId !== session?.tenant.id) return false
    if (activeBusiness) return c.businessId === activeBusiness.id
    return true
  })

  return (
    <div>
      <PageHeader
        title="Campaigns"
        description={
          activeBusiness
            ? `Campaigns for ${activeBusiness.name}`
            : 'Lead campaigns stay separated by business profile.'
        }
        actions={
          <Link to="/app/campaigns/new">
            <Button>New campaign</Button>
          </Link>
        }
      />
      {campaigns.length === 0 ? (
        <EmptyState
          title="Create your first lead campaign."
          description="Describe a lead requirement in natural language to create your first campaign."
          action={
            <Link to="/app/campaigns/new">
              <Button>Create campaign</Button>
            </Link>
          }
        />
      ) : (
        <div className="space-y-3">
          {campaigns.map((campaign) => (
            <Card key={campaign.id}>
              <CardBody className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <Link
                    to={`/app/campaigns/${campaign.id}`}
                    className="text-base font-semibold text-ink-900 hover:text-brand-700"
                  >
                    {campaign.name}
                  </Link>
                  <p className="mt-1 line-clamp-2 text-sm text-ink-500">
                    {campaign.naturalLanguageRequirement}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <CampaignStatusBadge status={campaign.status} />
                  <span className="text-xs text-ink-500">{campaign.creditsUsed} credits used</span>
                </div>
              </CardBody>
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}
