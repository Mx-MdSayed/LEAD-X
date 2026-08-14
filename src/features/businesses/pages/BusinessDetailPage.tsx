import { useParams, Link } from 'react-router-dom'
import { PageHeader } from '@/components/common/PageHeader'
import { Badge, Card, CardBody, ErrorState } from '@/components/ui'
import { seedData } from '@/data/seed'

export function BusinessDetailPage() {
  const { businessId } = useParams()
  const business = seedData.businesses.find((b) => b.id === businessId)

  if (!business) {
    return (
      <ErrorState
        title="Business not found"
        message="This business profile does not exist or is outside your workspace."
        action={
          <Link to="/app/businesses" className="text-sm font-medium text-brand-700 hover:underline">
            Back to businesses
          </Link>
        }
      />
    )
  }

  const campaigns = seedData.campaigns.filter((c) => c.businessId === business.id)

  return (
    <div>
      <PageHeader
        title={business.name}
        description={`${business.industry} · ${business.city ?? '—'}, ${business.state ?? '—'}`}
      />
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardBody className="space-y-3 text-sm">
            <p className="text-ink-700">{business.description}</p>
            <div className="grid gap-2 sm:grid-cols-2">
              <Field label="Business type" value={business.businessType} />
              <Field label="Target market" value={business.targetMarket ?? '—'} />
              <Field label="Website" value={business.website ?? '—'} />
              <Field label="Email" value={business.email ?? '—'} />
              <Field label="Phone" value={business.phone ?? '—'} />
              <Field label="Status" value={business.status} />
            </div>
            <div>
              <p className="mb-1 font-medium text-ink-800">Products</p>
              <div className="flex flex-wrap gap-2">
                {business.products.map((p) => (
                  <Badge key={p}>{p}</Badge>
                ))}
              </div>
            </div>
            <div>
              <p className="mb-1 font-medium text-ink-800">Services</p>
              <div className="flex flex-wrap gap-2">
                {business.services.map((s) => (
                  <Badge key={s} tone="brand">
                    {s}
                  </Badge>
                ))}
              </div>
            </div>
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <h2 className="mb-3 font-semibold text-ink-900">Campaigns</h2>
            <ul className="space-y-2 text-sm">
              {campaigns.map((c) => (
                <li key={c.id}>
                  <Link to={`/app/campaigns/${c.id}`} className="text-brand-700 hover:underline">
                    {c.name}
                  </Link>
                </li>
              ))}
              {campaigns.length === 0 ? <li className="text-ink-500">No campaigns yet</li> : null}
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
