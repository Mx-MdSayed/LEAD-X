import { Link } from 'react-router-dom'
import { PageHeader } from '@/components/common/PageHeader'
import { Badge, Button, Card, CardBody, EmptyState } from '@/components/ui'
import { useAuth } from '@/hooks/useAuth'
import { seedData } from '@/data/seed'

export function BusinessesPage() {
  const { session, setActiveBusinessId } = useAuth()
  const businesses = seedData.businesses.filter((b) => b.tenantId === session?.tenant.id)

  return (
    <div>
      <PageHeader
        title="Businesses"
        description="One workspace can manage multiple business profiles and separated campaigns."
        actions={<Button disabled>New business (soon)</Button>}
      />
      {businesses.length === 0 ? (
        <EmptyState
          title="No businesses yet"
          description="Create a business profile to start organizing lead campaigns."
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {businesses.map((biz) => (
            <Card key={biz.id}>
              <CardBody>
                <div className="mb-3 flex items-start justify-between gap-3">
                  <div>
                    <Link
                      to={`/app/businesses/${biz.id}`}
                      className="text-lg font-semibold text-ink-900 hover:text-brand-700"
                    >
                      {biz.name}
                    </Link>
                    <p className="text-sm text-ink-500">{biz.industry}</p>
                  </div>
                  <Badge tone={biz.status === 'active' ? 'success' : 'neutral'}>{biz.status}</Badge>
                </div>
                <p className="line-clamp-2 text-sm text-ink-600">{biz.description}</p>
                <div className="mt-4 flex gap-2">
                  <Button size="sm" variant="outline" onClick={() => setActiveBusinessId(biz.id)}>
                    Switch to
                  </Button>
                  <Link to={`/app/businesses/${biz.id}`}>
                    <Button size="sm" variant="ghost">
                      View
                    </Button>
                  </Link>
                </div>
              </CardBody>
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}
