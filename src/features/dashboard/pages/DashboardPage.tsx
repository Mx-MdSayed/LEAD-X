import type { ReactNode } from 'react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Building2, Target, Users, Sparkles } from 'lucide-react'
import { PageHeader } from '@/components/common/PageHeader'
import { Badge, Button, Card, CardBody, LoadingState } from '@/components/ui'
import { CampaignStatusBadge, LeadStatusBadge } from '@/components/common/StatusBadge'
import { useAuth } from '@/hooks/useAuth'
import { services } from '@/services'
import { formatPrice, getPlanById } from '@/config/plans'
import { seedData } from '@/data/seed'
import type { TenantAnalyticsSnapshot } from '@/services/analytics/analyticsService'

export function DashboardPage() {
  const { session, activeBusiness, businesses, switchBusiness } = useAuth()
  const [filter, setFilter] = useState<string>('all')
  const [loading, setLoading] = useState(true)
  const [metrics, setMetrics] = useState<TenantAnalyticsSnapshot | null>(null)

  useEffect(() => {
    void (async () => {
      setLoading(true)
      try {
        setMetrics(await services.analytics.getTenantDashboard(filter === 'all' ? null : filter))
      } catch {
        setMetrics(null)
      } finally {
        setLoading(false)
      }
    })()
  }, [filter])

  const subscription = seedData.subscriptions.find((s) => s.tenantId === session?.tenant.id)
  const plan = subscription ? getPlanById(subscription.planId) : null
  const credits = seedData.creditAccounts.find((c) => c.tenantId === session?.tenant.id)

  const scopedBusinessId = filter === 'all' ? activeBusiness?.id : filter
  const campaigns = seedData.campaigns.filter((c) => {
    if (c.tenantId !== session?.tenant.id) return false
    if (filter !== 'all') return c.businessId === filter
    return true
  })
  const leads = seedData.leads.filter((l) => {
    if (l.tenantId !== session?.tenant.id) return false
    if (filter !== 'all') return l.businessId === filter
    return true
  })

  if (businesses.length === 0) {
    return (
      <div>
        <PageHeader
          title="Create your first business"
          description="A workspace can manage multiple businesses. Start by creating one."
          actions={
            <Link to="/app/businesses/new">
              <Button>Create business</Button>
            </Link>
          }
        />
      </div>
    )
  }

  return (
    <div>
      <PageHeader
        title={`Welcome, ${session?.user.fullName.split(' ')[0] ?? 'there'}`}
        description="Discover → Verify → Qualify → Score → Manage → Export"
        actions={
          <Link to="/app/campaigns/new">
            <Button>New campaign</Button>
          </Link>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <label className="text-sm text-ink-600">
          Business filter{' '}
          <select
            className="ml-2 rounded-lg border border-ink-200 bg-white px-3 py-1.5 text-sm"
            value={filter}
            onChange={(e) => {
              const value = e.target.value
              setFilter(value)
              if (value !== 'all') void switchBusiness(value)
            }}
            aria-label="Business filter"
          >
            <option value="all">All Businesses</option>
            {businesses.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </label>
        {filter !== 'all' ? (
          <Badge tone="brand">{businesses.find((b) => b.id === filter)?.name}</Badge>
        ) : (
          <Badge tone="neutral">Tenant aggregate</Badge>
        )}
      </div>

      <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
        Development mode uses clearly labeled <strong>[MOCK]</strong> lead data. Mock records are
        never presented as production-verified leads.
      </div>

      {loading || !metrics ? (
        <LoadingState />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard label="Businesses" value={String(metrics.businesses)} icon={<Building2 className="h-4 w-4" />} />
          <StatCard
            label="Active campaigns"
            value={String(metrics.activeCampaigns)}
            icon={<Target className="h-4 w-4" />}
          />
          <StatCard label="Leads" value={String(metrics.totalLeads)} icon={<Users className="h-4 w-4" />} />
          <StatCard
            label="Avg quality"
            value={metrics.averageQualityScore != null ? String(metrics.averageQualityScore) : '—'}
            icon={<Sparkles className="h-4 w-4" />}
          />
          <StatCard label="Verified" value={String(metrics.verifiedLeads)} icon={<Badge tone="success">V</Badge>} />
          <StatCard label="Qualified" value={String(metrics.qualifiedLeads)} icon={<Badge tone="brand">Q</Badge>} />
          <StatCard
            label="Credits used"
            value={String(metrics.creditsUsed)}
            icon={<Badge>Cr</Badge>}
          />
          <StatCard
            label="Plan"
            value={plan ? `${plan.name} · ${formatPrice(plan.monthlyPrice)}` : '—'}
            icon={<Badge tone="brand">Sub</Badge>}
          />
        </div>
      )}

      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <Card>
          <CardBody>
            <div className="mb-4 flex items-center justify-between">
              <h2 className="font-semibold text-ink-900">Active context</h2>
              <Badge tone="brand">
                {filter === 'all' ? 'All businesses' : activeBusiness?.name ?? '—'}
              </Badge>
            </div>
            <dl className="space-y-2 text-sm">
              <Row label="Workspace" value={session?.tenant.name ?? '—'} />
              <Row label="Role" value={session?.membership.role ?? '—'} />
              <Row
                label="Credits remaining"
                value={
                  credits?.remainingCredits != null ? String(credits.remainingCredits) : 'Configurable'
                }
              />
              <Row
                label="Campaign limit"
                value={
                  plan?.activeCampaignLimit == null ? 'Unlimited' : String(plan.activeCampaignLimit)
                }
              />
            </dl>
          </CardBody>
        </Card>

        <Card>
          <CardBody>
            <div className="mb-4 flex items-center justify-between">
              <h2 className="font-semibold text-ink-900">Recent campaigns</h2>
              <Link to="/app/campaigns" className="text-sm font-medium text-brand-700 hover:underline">
                View all
              </Link>
            </div>
            <ul className="space-y-3">
              {campaigns.slice(0, 4).map((campaign) => (
                <li key={campaign.id} className="flex items-center justify-between gap-3 text-sm">
                  <div className="min-w-0">
                    <Link
                      to={`/app/campaigns/${campaign.id}`}
                      className="block truncate font-medium text-ink-900 hover:text-brand-700"
                    >
                      {campaign.name}
                    </Link>
                    <p className="truncate text-ink-500">
                      {campaign.targeting.locations.join(', ') || 'No locations'}
                    </p>
                  </div>
                  <CampaignStatusBadge status={campaign.status} />
                </li>
              ))}
            </ul>
          </CardBody>
        </Card>
      </div>

      <Card className="mt-4">
        <CardBody>
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-semibold text-ink-900">Latest leads</h2>
            <Link
              to={
                scopedBusinessId
                  ? `/app/leads?businessId=${scopedBusinessId}`
                  : '/app/leads'
              }
              className="text-sm font-medium text-brand-700 hover:underline"
            >
              Open lead feed
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="border-b border-ink-100 text-ink-500">
                <tr>
                  <th className="px-2 py-2 font-medium">Company</th>
                  <th className="hidden px-2 py-2 font-medium sm:table-cell">Location</th>
                  <th className="px-2 py-2 font-medium">Status</th>
                  <th className="hidden px-2 py-2 font-medium md:table-cell">Source</th>
                </tr>
              </thead>
              <tbody>
                {leads.slice(0, 8).map((lead) => (
                  <tr key={lead.id} className="border-b border-ink-50">
                    <td className="px-2 py-3">
                      <Link
                        to={`/app/leads/${lead.id}`}
                        className="font-medium text-ink-900 hover:text-brand-700"
                      >
                        {lead.businessName || lead.companyName}
                      </Link>
                      {lead.isMock ? (
                        <Badge className="ml-2" tone="warning">
                          mock
                        </Badge>
                      ) : null}
                    </td>
                    <td className="hidden px-2 py-3 text-ink-600 sm:table-cell">
                      {[lead.city, lead.state].filter(Boolean).join(', ')}
                    </td>
                    <td className="px-2 py-3">
                      <LeadStatusBadge status={lead.status} />
                    </td>
                    <td className="hidden px-2 py-3 text-ink-500 md:table-cell">
                      {lead.sourceProvider}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardBody>
      </Card>
    </div>
  )
}

function StatCard({
  label,
  value,
  icon,
}: {
  label: string
  value: string
  icon: ReactNode
}) {
  return (
    <Card>
      <CardBody>
        <div className="flex items-center justify-between text-ink-500">
          <span className="text-sm">{label}</span>
          {icon}
        </div>
        <p className="mt-2 truncate font-display text-2xl font-semibold text-ink-900">{value}</p>
      </CardBody>
    </Card>
  )
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <dt className="text-ink-500">{label}</dt>
      <dd className="font-medium text-ink-900">{value}</dd>
    </div>
  )
}
