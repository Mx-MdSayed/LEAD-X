import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { PageHeader } from '@/components/common/PageHeader'
import {
  Badge,
  Button,
  Card,
  CardBody,
  EmptyState,
  ErrorState,
  LoadingState,
} from '@/components/ui'
import { useAuth } from '@/hooks/useAuth'
import { services } from '@/services'
import type { BusinessListItem } from '@/types'
import { seedData } from '@/data/seed'

export function BusinessDetailPage() {
  const { businessId } = useParams()
  const { can, switchBusiness, activeBusinessId } = useAuth()
  const [loading, setLoading] = useState(true)
  const [business, setBusiness] = useState<BusinessListItem | null>(null)
  const [error, setError] = useState(false)

  useEffect(() => {
    void (async () => {
      if (!businessId) return
      setLoading(true)
      setError(false)
      try {
        setBusiness(await services.businesses.getBusiness(businessId))
      } catch {
        setError(true)
        setBusiness(null)
      } finally {
        setLoading(false)
      }
    })()
  }, [businessId])

  if (loading) return <LoadingState />
  if (error || !business) {
    return (
      <ErrorState
        title="Business not found"
        message="This business does not exist or is outside your workspace."
        action={
          <Link to="/app/businesses" className="text-sm font-medium text-brand-700 hover:underline">
            Back to businesses
          </Link>
        }
      />
    )
  }

  const campaigns = seedData.campaigns.filter((c) => c.businessId === business.id)
  const leads = seedData.leads.filter((l) => l.businessId === business.id)

  return (
    <div>
      <PageHeader
        title={business.name}
        description={`${business.industry} · ${[business.city, business.state, business.country].filter(Boolean).join(', ') || '—'}`}
        actions={
          <div className="flex flex-wrap gap-2">
            {business.status === 'active' && business.id !== activeBusinessId ? (
              <Button variant="outline" onClick={() => void switchBusiness(business.id)}>
                Set active
              </Button>
            ) : null}
            {can('business.update') ? (
              <Link to={`/app/businesses/${business.id}/edit`}>
                <Button>Edit</Button>
              </Link>
            ) : null}
          </div>
        }
      />

      <div className="mb-4 flex flex-wrap gap-2">
        <Badge tone={business.status === 'active' ? 'success' : 'neutral'}>{business.status}</Badge>
        {business.id === activeBusinessId ? <Badge tone="brand">Currently active</Badge> : null}
        <Badge>{business.businessType}</Badge>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardBody className="space-y-4 text-sm">
            <section>
              <h2 className="mb-2 font-semibold text-ink-900">Overview</h2>
              <p className="text-ink-700">{business.description || 'No description yet.'}</p>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                <Field label="Website" value={business.website ?? '—'} />
                <Field label="Email" value={business.email ?? '—'} />
                <Field label="Phone" value={business.phone ?? '—'} />
                <Field
                  label="Address"
                  value={
                    [business.address, business.city, business.state, business.postalCode, business.country]
                      .filter(Boolean)
                      .join(', ') || '—'
                  }
                />
              </div>
            </section>
            <section>
              <h2 className="mb-2 font-semibold text-ink-900">Products & services</h2>
              <div className="mb-2 flex flex-wrap gap-2">
                {business.products.length
                  ? business.products.map((p) => <Badge key={p}>{p}</Badge>)
                  : <span className="text-ink-500">No products listed</span>}
              </div>
              <div className="flex flex-wrap gap-2">
                {business.services.length
                  ? business.services.map((s) => (
                      <Badge key={s} tone="brand">
                        {s}
                      </Badge>
                    ))
                  : <span className="text-ink-500">No services listed</span>}
              </div>
            </section>
            <section>
              <h2 className="mb-2 font-semibold text-ink-900">Target market</h2>
              <p className="text-ink-700">{business.targetMarket || 'Not specified yet.'}</p>
            </section>
          </CardBody>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardBody>
              <h2 className="mb-3 font-semibold text-ink-900">Campaigns</h2>
              {campaigns.length === 0 ? (
                <EmptyState
                  className="border-0 bg-transparent p-0 py-4"
                  title="Create your first lead campaign."
                  description="Campaigns stay scoped to this business."
                />
              ) : (
                <ul className="space-y-2 text-sm">
                  {campaigns.map((c) => (
                    <li key={c.id}>
                      <Link to={`/app/campaigns/${c.id}`} className="text-brand-700 hover:underline">
                        {c.name}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </CardBody>
          </Card>
          <Card>
            <CardBody>
              <h2 className="mb-3 font-semibold text-ink-900">Leads</h2>
              {leads.length === 0 ? (
                <EmptyState
                  className="border-0 bg-transparent p-0 py-4"
                  title="Your verified leads will appear here."
                />
              ) : (
                <ul className="space-y-2 text-sm">
                  {leads.map((l) => (
                    <li key={l.id}>
                      <Link to={`/app/leads/${l.id}`} className="text-brand-700 hover:underline">
                        {l.businessName || l.companyName}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </CardBody>
          </Card>
          <Card>
            <CardBody>
              <h2 className="mb-2 font-semibold text-ink-900">Analytics</h2>
              <EmptyState
                className="border-0 bg-transparent p-0 py-4"
                title="Analytics coming soon"
                description="No fake production statistics are shown."
              />
            </CardBody>
          </Card>
          <Card>
            <CardBody>
              <h2 className="mb-2 font-semibold text-ink-900">Settings</h2>
              <p className="text-sm text-ink-600">
                Archive/restore and edit controls are available from the business list and edit page.
              </p>
            </CardBody>
          </Card>
        </div>
      </div>
    </div>
  )
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-ink-500">{label}</p>
      <p className="font-medium text-ink-900 break-all">{value}</p>
    </div>
  )
}
