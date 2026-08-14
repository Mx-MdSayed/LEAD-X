import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { PageHeader } from '@/components/common/PageHeader'
import {
  LeadStatusBadge,
  VerificationStatusBadge,
} from '@/components/common/StatusBadge'
import {
  Badge,
  Button,
  Card,
  CardBody,
  EmptyState,
  Input,
  LoadingState,
  useToast,
} from '@/components/ui'
import { useAuth } from '@/hooks/useAuth'
import { services } from '@/services'
import type { Lead, LeadListFilters } from '@/types'
import { toUserSafeError } from '@/lib/errors'
import { seedData } from '@/data/seed'

function useDebounced<T>(value: T, ms = 300): T {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const t = window.setTimeout(() => setDebounced(value), ms)
    return () => window.clearTimeout(t)
  }, [value, ms])
  return debounced
}

export function LeadsPage() {
  const { activeBusiness, businesses, can } = useAuth()
  const { push } = useToast()
  const [loading, setLoading] = useState(true)
  const [leads, setLeads] = useState<Lead[]>([])
  const [search, setSearch] = useState('')
  const debouncedSearch = useDebounced(search)
  const [filters, setFilters] = useState<LeadListFilters>({
    businessId: activeBusiness?.id ?? null,
  })

  const campaigns = useMemo(
    () =>
      seedData.campaigns.filter(
        (c) =>
          (!filters.businessId || c.businessId === filters.businessId) &&
          businesses.some((b) => b.id === c.businessId),
      ),
    [filters.businessId, businesses],
  )

  useEffect(() => {
    setFilters((f) => ({ ...f, businessId: activeBusiness?.id ?? null }))
  }, [activeBusiness?.id])

  useEffect(() => {
    if (!can('lead.view')) {
      setLoading(false)
      return
    }
    void (async () => {
      setLoading(true)
      try {
        const rows = await services.leadService.listLeads({
          ...filters,
          search: debouncedSearch || null,
        })
        setLeads(rows)
      } catch (error) {
        const safe = toUserSafeError(error)
        push({ title: safe.title, description: safe.message, tone: 'error' })
      } finally {
        setLoading(false)
      }
    })()
  }, [filters, debouncedSearch, can, push])

  if (!can('lead.view')) {
    return (
      <EmptyState
        title="Access denied"
        description="You do not have permission to view leads."
      />
    )
  }

  return (
    <div>
      <PageHeader
        title="Leads"
        description="Newly discovered leads start unverified. Quality scoring arrives in a later prompt."
        actions={
          <Button variant="outline" disabled>
            Export (soon)
          </Button>
        }
      />

      <Card className="mb-4">
        <CardBody className="grid gap-3 lg:grid-cols-4">
          <Input
            label="Search"
            placeholder="Business, email, phone, website…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <label className="block space-y-1.5 text-sm">
            <span className="font-medium text-ink-700">Campaign</span>
            <select
              className="h-10 w-full rounded-lg border border-ink-200 px-3 text-sm"
              value={filters.campaignId ?? ''}
              onChange={(e) =>
                setFilters((f) => ({ ...f, campaignId: e.target.value || null }))
              }
            >
              <option value="">All campaigns</option>
              {campaigns.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <Input
            label="Industry"
            value={filters.industry ?? ''}
            onChange={(e) =>
              setFilters((f) => ({ ...f, industry: e.target.value || null }))
            }
          />
          <Input
            label="Location"
            value={filters.location ?? ''}
            onChange={(e) =>
              setFilters((f) => ({ ...f, location: e.target.value || null }))
            }
          />
          <Input
            label="Business type"
            value={filters.businessType ?? ''}
            onChange={(e) =>
              setFilters((f) => ({ ...f, businessType: e.target.value || null }))
            }
          />
          <label className="block space-y-1.5 text-sm">
            <span className="font-medium text-ink-700">Status</span>
            <select
              className="h-10 w-full rounded-lg border border-ink-200 px-3 text-sm"
              value={filters.status ?? ''}
              onChange={(e) =>
                setFilters((f) => ({
                  ...f,
                  status: (e.target.value || null) as LeadListFilters['status'],
                }))
              }
            >
              <option value="">All</option>
              <option value="discovered">Discovered</option>
              <option value="in_review">In review</option>
              <option value="verified">Verified</option>
              <option value="contacted">Contacted</option>
              <option value="archived">Archived</option>
            </select>
          </label>
          <label className="block space-y-1.5 text-sm">
            <span className="font-medium text-ink-700">Verification</span>
            <select
              className="h-10 w-full rounded-lg border border-ink-200 px-3 text-sm"
              value={filters.verificationStatus ?? ''}
              onChange={(e) =>
                setFilters((f) => ({
                  ...f,
                  verificationStatus: (e.target.value ||
                    null) as LeadListFilters['verificationStatus'],
                }))
              }
            >
              <option value="">All</option>
              <option value="pending">Pending</option>
              <option value="in_progress">In progress</option>
              <option value="verified">Verified</option>
              <option value="failed">Failed</option>
            </select>
          </label>
          <Input
            label="Source"
            value={filters.source ?? ''}
            onChange={(e) =>
              setFilters((f) => ({ ...f, source: e.target.value || null }))
            }
          />
        </CardBody>
      </Card>

      {loading ? <LoadingState /> : null}

      {!loading && leads.length === 0 ? (
        <EmptyState
          title="No leads yet"
          description="Activate a campaign and run Find Leads. LeadX never fabricates leads to hit a quota."
          action={
            <Link to="/app/campaigns">
              <Button>View campaigns</Button>
            </Link>
          }
        />
      ) : null}

      {!loading && leads.length > 0 ? (
        <>
          <Card className="hidden md:block">
            <CardBody className="overflow-x-auto p-0">
              <table className="min-w-full text-left text-sm">
                <thead className="border-b border-ink-100 bg-ink-50/80 text-ink-500">
                  <tr>
                    <th className="px-4 py-3 font-medium">Business</th>
                    <th className="px-4 py-3 font-medium">Industry</th>
                    <th className="px-4 py-3 font-medium">Type</th>
                    <th className="px-4 py-3 font-medium">Location</th>
                    <th className="px-4 py-3 font-medium">Source</th>
                    <th className="px-4 py-3 font-medium">Verification</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium">Quality</th>
                    <th className="px-4 py-3 font-medium">Created</th>
                  </tr>
                </thead>
                <tbody>
                  {leads.map((lead) => (
                    <tr key={lead.id} className="border-b border-ink-50">
                      <td className="px-4 py-3">
                        <Link
                          to={`/app/leads/${lead.id}`}
                          className="font-medium text-ink-900 hover:text-brand-700"
                        >
                          {lead.businessName}
                        </Link>
                        {lead.isMock ? (
                          <Badge className="ml-2" tone="warning">
                            mock
                          </Badge>
                        ) : null}
                      </td>
                      <td className="px-4 py-3 text-ink-600">{lead.industry ?? '—'}</td>
                      <td className="px-4 py-3 text-ink-600">{lead.businessType ?? '—'}</td>
                      <td className="px-4 py-3 text-ink-600">
                        {[lead.city, lead.state].filter(Boolean).join(', ') || '—'}
                      </td>
                      <td className="px-4 py-3 text-ink-600">{lead.sourceProvider}</td>
                      <td className="px-4 py-3">
                        <VerificationStatusBadge status={lead.verificationStatus} />
                      </td>
                      <td className="px-4 py-3">
                        <LeadStatusBadge status={lead.status} />
                      </td>
                      <td className="px-4 py-3 text-ink-500">
                        {lead.qualityScore == null ? 'Pending' : lead.qualityScore}
                      </td>
                      <td className="px-4 py-3 text-ink-500">
                        {new Date(lead.createdAt).toLocaleDateString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardBody>
          </Card>

          <div className="space-y-3 md:hidden">
            {leads.map((lead) => (
              <Card key={lead.id}>
                <CardBody>
                  <Link to={`/app/leads/${lead.id}`} className="font-semibold text-ink-900">
                    {lead.businessName}
                  </Link>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <LeadStatusBadge status={lead.status} />
                    <VerificationStatusBadge status={lead.verificationStatus} />
                    {lead.isMock ? <Badge tone="warning">mock</Badge> : null}
                  </div>
                  <p className="mt-2 text-sm text-ink-500">
                    {lead.sourceProvider} · Quality: Pending
                  </p>
                </CardBody>
              </Card>
            ))}
          </div>
        </>
      ) : null}
    </div>
  )
}
