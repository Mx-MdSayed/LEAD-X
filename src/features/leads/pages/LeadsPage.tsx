import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { PageHeader } from '@/components/common/PageHeader'
import {
  LeadStatusBadge,
  QualificationStatusBadge,
  QualityClassificationBadge,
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
import { QUALITY_SCORE_DISCLAIMER } from '@/features/leads/components/LeadQualificationPanel'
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
    sortBy: 'newest',
    inboxView: 'all',
  })
  const [scopeMode, setScopeMode] = useState<'active' | 'all' | 'business'>('active')

  const [selected, setSelected] = useState<string[]>([])
  const [verifying, setVerifying] = useState(false)
  const [qualifying, setQualifying] = useState(false)
  const [resultMap, setResultMap] = useState<
    Record<string, { score: number | null; verifiedAt: string | null }>
  >({})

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
    if (scopeMode === 'active') {
      setFilters((f) => ({ ...f, businessId: activeBusiness?.id ?? null }))
    }
  }, [activeBusiness?.id, scopeMode])

  const reload = async () => {
    const rows = await services.leadService.listLeads({
      ...filters,
      search: debouncedSearch || null,
    })
    setLeads(rows)
    const map: Record<string, { score: number | null; verifiedAt: string | null }> = {}
    await Promise.all(
      rows.map(async (lead) => {
        const result = await services.verificationQueue.getResult(lead.id)
        map[lead.id] = {
          score: result?.confidenceScore ?? null,
          verifiedAt: result?.verifiedAt ?? null,
        }
      }),
    )
    setResultMap(map)
  }

  useEffect(() => {
    if (!can('lead.view')) {
      setLoading(false)
      return
    }
    void (async () => {
      setLoading(true)
      try {
        await reload()
      } catch (error) {
        const safe = toUserSafeError(error)
        push({ title: safe.title, description: safe.message, tone: 'error' })
      } finally {
        setLoading(false)
      }
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filters, debouncedSearch, can, push])

  const toggleSelect = (id: string) => {
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
  }

  const verifySelected = async () => {
    if (!selected.length) return
    setVerifying(true)
    try {
      await services.verificationQueue.enqueueSelected(selected)
      push({ title: 'Batch verification complete', tone: 'success' })
      setSelected([])
      await reload()
    } catch (error) {
      const safe = toUserSafeError(error)
      push({ title: safe.title, description: safe.message, tone: 'error' })
    } finally {
      setVerifying(false)
    }
  }

  const qualifySelected = async () => {
    if (!selected.length) return
    setQualifying(true)
    try {
      const { results, failures } = await services.qualification.qualifyBatch(selected)
      push({
        title: `AI qualified ${results.length} lead(s)`,
        description: failures.length
          ? `${failures.length} failed — check permissions/credits.`
          : undefined,
        tone: failures.length ? 'error' : 'success',
      })
      setSelected([])
      await reload()
    } catch (error) {
      const safe = toUserSafeError(error)
      push({ title: safe.title, description: safe.message, tone: 'error' })
    } finally {
      setQualifying(false)
    }
  }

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
        description="Discovery → verification → AI qualification. Scores are relevance/data-quality indicators — never conversion guarantees."
        actions={
          <div className="flex flex-wrap gap-2">
            {can('lead.verify') ? (
              <Button
                variant="secondary"
                disabled={!selected.length || verifying || qualifying}
                loading={verifying}
                onClick={() => void verifySelected()}
              >
                Verify Selected ({selected.length})
              </Button>
            ) : null}
            {can('lead.qualify') ? (
              <Button
                disabled={!selected.length || verifying || qualifying}
                loading={qualifying}
                onClick={() => void qualifySelected()}
              >
                AI Qualify Selected ({selected.length})
              </Button>
            ) : null}
            <Button variant="outline" disabled>
              Export (soon)
            </Button>
          </div>
        }
      />

      <p className="mb-4 text-xs text-ink-500" title={QUALITY_SCORE_DISCLAIMER}>
        {QUALITY_SCORE_DISCLAIMER}
      </p>

      <div className="mb-4 flex flex-wrap gap-2">
        {(
          [
            ['all', 'All leads'],
            ['new_today', 'New today'],
            ['verified', 'Verified'],
            ['qualified', 'Qualified'],
            ['high_quality', 'High quality'],
            ['recommended', 'Recommended'],
            ['saved', 'Saved'],
            ['viewed', 'Viewed'],
          ] as const
        ).map(([id, label]) => (
          <Button
            key={id}
            size="sm"
            variant={filters.inboxView === id ? 'primary' : 'outline'}
            onClick={() => setFilters((f) => ({ ...f, inboxView: id }))}
          >
            {label}
          </Button>
        ))}
      </div>

      <Card className="mb-4">
        <CardBody className="grid gap-3 lg:grid-cols-4">
          <Input
            label="Search"
            placeholder="Business, email, phone, website…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <label className="block space-y-1.5 text-sm">
            <span className="font-medium text-ink-700">Business</span>
            <select
              className="h-10 w-full rounded-lg border border-ink-200 px-3 text-sm"
              value={
                scopeMode === 'all' ? 'all' : (filters.businessId ?? activeBusiness?.id ?? '')
              }
              onChange={(e) => {
                const value = e.target.value
                if (value === 'all') {
                  setScopeMode('all')
                  setFilters((f) => ({ ...f, businessId: null, campaignId: null }))
                } else {
                  setScopeMode('business')
                  setFilters((f) => ({ ...f, businessId: value, campaignId: null }))
                }
              }}
            >
              <option value="all">All businesses</option>
              {businesses.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </label>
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
              <option value="partially_verified">Partially verified</option>
              <option value="failed">Failed</option>
              <option value="expired">Expired</option>
              <option value="unverifiable">Unverifiable</option>
              <option value="unavailable">Unable to verify (legacy)</option>
            </select>
          </label>
          <label className="block space-y-1.5 text-sm">
            <span className="font-medium text-ink-700">Qualification</span>
            <select
              className="h-10 w-full rounded-lg border border-ink-200 px-3 text-sm"
              value={filters.qualificationStatus ?? ''}
              onChange={(e) =>
                setFilters((f) => ({
                  ...f,
                  qualificationStatus: (e.target.value ||
                    null) as LeadListFilters['qualificationStatus'],
                }))
              }
            >
              <option value="">All</option>
              <option value="qualified">Qualified</option>
              <option value="partially_qualified">Partially qualified</option>
              <option value="unqualified">Unqualified</option>
              <option value="insufficient_data">Insufficient data</option>
              <option value="requires_review">Requires review</option>
            </select>
          </label>
          <label className="block space-y-1.5 text-sm">
            <span className="font-medium text-ink-700">Quality class</span>
            <select
              className="h-10 w-full rounded-lg border border-ink-200 px-3 text-sm"
              value={filters.qualityClassification ?? ''}
              onChange={(e) =>
                setFilters((f) => ({
                  ...f,
                  qualityClassification: (e.target.value ||
                    null) as LeadListFilters['qualityClassification'],
                }))
              }
            >
              <option value="">All</option>
              <option value="excellent">Excellent</option>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
              <option value="very_low">Very low</option>
              <option value="not_scored">Not scored</option>
            </select>
          </label>
          <Input
            label="Quality min"
            type="number"
            min={0}
            max={100}
            value={filters.qualityMin ?? ''}
            onChange={(e) =>
              setFilters((f) => ({
                ...f,
                qualityMin: e.target.value === '' ? null : Number(e.target.value),
              }))
            }
          />
          <Input
            label="Relevance min"
            type="number"
            min={0}
            max={100}
            value={filters.relevanceMin ?? ''}
            onChange={(e) =>
              setFilters((f) => ({
                ...f,
                relevanceMin: e.target.value === '' ? null : Number(e.target.value),
              }))
            }
          />
          <label className="block space-y-1.5 text-sm">
            <span className="font-medium text-ink-700">Sort</span>
            <select
              className="h-10 w-full rounded-lg border border-ink-200 px-3 text-sm"
              value={filters.sortBy ?? 'newest'}
              onChange={(e) =>
                setFilters((f) => ({
                  ...f,
                  sortBy: (e.target.value || 'newest') as LeadListFilters['sortBy'],
                }))
              }
            >
              <option value="newest">Newest</option>
              <option value="oldest">Oldest</option>
              <option value="quality_desc">Highest Quality</option>
              <option value="trust_desc">Highest Trust</option>
              <option value="intent_desc">Highest Intent</option>
              <option value="confidence_desc">Highest Confidence</option>
              <option value="relevance_desc">Relevance: High → Low</option>
              <option value="verification_desc">Verification: High → Low</option>
              <option value="recently_verified">Recently Verified</option>
            </select>
          </label>
          <Input
            label="Trust min"
            type="number"
            min={0}
            max={100}
            value={filters.trustMin ?? ''}
            onChange={(e) =>
              setFilters((f) => ({
                ...f,
                trustMin: e.target.value === '' ? null : Number(e.target.value),
              }))
            }
          />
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
                    <th className="px-4 py-3 font-medium">
                      <span className="sr-only">Select</span>
                    </th>
                    <th className="px-4 py-3 font-medium">Business</th>
                    <th className="px-4 py-3 font-medium">Industry</th>
                    <th className="px-4 py-3 font-medium">Location</th>
                    <th className="px-4 py-3 font-medium">Trust</th>
                    <th className="px-4 py-3 font-medium">Verification</th>
                    <th className="px-4 py-3 font-medium">Quality</th>
                    <th className="px-4 py-3 font-medium">Relevance</th>
                    <th className="px-4 py-3 font-medium">Intent</th>
                    <th className="px-4 py-3 font-medium">Qualification</th>
                    <th className="px-4 py-3 font-medium">Last Verified</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {leads.map((lead) => {
                    const meta = resultMap[lead.id]
                    return (
                      <tr key={lead.id} className="border-b border-ink-50">
                        <td className="px-4 py-3">
                          <input
                            type="checkbox"
                            checked={selected.includes(lead.id)}
                            onChange={() => toggleSelect(lead.id)}
                            aria-label={`Select ${lead.businessName}`}
                          />
                        </td>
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
                          {lead.deliveryStatus === 'delivered' &&
                          filters.inboxView === 'new_today' ? (
                            <Badge className="ml-2" tone="brand">
                              new
                            </Badge>
                          ) : null}
                        </td>
                        <td className="px-4 py-3 text-ink-600">{lead.industry ?? '—'}</td>
                        <td className="px-4 py-3 text-ink-600">
                          {[lead.city, lead.state].filter(Boolean).join(', ') || '—'}
                        </td>
                        <td className="px-4 py-3 text-ink-700">
                          {lead.trustScore != null ? `${lead.trustScore}` : '—'}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-col gap-1">
                            <VerificationStatusBadge status={lead.verificationStatus} />
                            <span className="text-xs text-ink-500">
                              {meta?.score != null ? `conf ${meta.score}/100` : '—'}
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <QualityClassificationBadge
                            classification={lead.qualityClassification}
                            score={lead.qualityScore}
                          />
                        </td>
                        <td className="px-4 py-3 text-ink-600">
                          {lead.relevanceScore != null ? lead.relevanceScore : 'N/A'}
                        </td>
                        <td className="px-4 py-3 text-ink-600">
                          {lead.intentScore != null ? lead.intentScore : 'N/A'}
                        </td>
                        <td className="px-4 py-3">
                          <QualificationStatusBadge status={lead.qualificationStatus} />
                        </td>
                        <td className="px-4 py-3 text-ink-500 text-xs">
                          {lead.lastVerifiedAt
                            ? new Date(lead.lastVerifiedAt).toLocaleDateString()
                            : '—'}
                        </td>
                        <td className="px-4 py-3">
                          <LeadStatusBadge status={lead.status} />
                        </td>
                      </tr>
                    )
                  })}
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
                    <QualificationStatusBadge status={lead.qualificationStatus} />
                    <QualityClassificationBadge
                      classification={lead.qualityClassification}
                      score={lead.qualityScore}
                    />
                    {lead.isMock ? <Badge tone="warning">mock</Badge> : null}
                  </div>
                  <p className="mt-2 text-sm text-ink-500">
                    Relevance: {lead.relevanceScore ?? 'N/A'} · Intent:{' '}
                    {lead.intentScore ?? 'N/A'} · Verification confidence:{' '}
                    {resultMap[lead.id]?.score != null
                      ? `${resultMap[lead.id]!.score}/100`
                      : '—'}
                  </p>
                  {can('lead.verify') || can('lead.qualify') ? (
                    <label className="mt-2 flex items-center gap-2 text-sm text-ink-600">
                      <input
                        type="checkbox"
                        checked={selected.includes(lead.id)}
                        onChange={() => toggleSelect(lead.id)}
                      />
                      Select for batch actions
                    </label>
                  ) : null}
                </CardBody>
              </Card>
            ))}
          </div>
        </>
      ) : null}
    </div>
  )
}
