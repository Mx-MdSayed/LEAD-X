import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { PageHeader } from '@/components/common/PageHeader'
import { VerificationStatusBadge } from '@/components/common/StatusBadge'
import {
  Badge,
  Button,
  Card,
  CardBody,
  EmptyState,
  LoadingState,
  useToast,
} from '@/components/ui'
import { useAuth } from '@/hooks/useAuth'
import { services } from '@/services'
import type { Lead, VerificationBatchJob } from '@/types'
import { toUserSafeError } from '@/lib/errors'
import { seedData } from '@/data/seed'
import { cn } from '@/lib/cn'

type TabId =
  | 'pending'
  | 'in_progress'
  | 'verified'
  | 'partially_verified'
  | 'failed'
  | 'expired'
  | 'unverifiable'

const TABS: Array<{ id: TabId; label: string }> = [
  { id: 'pending', label: 'Pending' },
  { id: 'in_progress', label: 'Processing' },
  { id: 'verified', label: 'Verified' },
  { id: 'partially_verified', label: 'Partially Verified' },
  { id: 'failed', label: 'Failed' },
  { id: 'expired', label: 'Expired' },
  { id: 'unverifiable', label: 'Unverifiable' },
]

export function VerificationPage() {
  const { activeBusiness, businesses, can } = useAuth()
  const { push } = useToast()
  const [tab, setTab] = useState<TabId>('pending')
  const [loading, setLoading] = useState(true)
  const [leads, setLeads] = useState<Lead[]>([])
  const [selected, setSelected] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [batches, setBatches] = useState<VerificationBatchJob[]>([])
  const [campaignId, setCampaignId] = useState('')
  const [minTrust, setMinTrust] = useState('')
  const [maxTrust, setMaxTrust] = useState('')
  const [qualityReport, setQualityReport] = useState<Awaited<
    ReturnType<typeof services.dataQuality.forCampaign>
  > | null>(null)

  const campaigns = useMemo(
    () =>
      seedData.campaigns.filter(
        (c) =>
          c.tenantId === (businesses[0]?.tenantId ?? seedData.tenants[0]?.id) &&
          (!activeBusiness || c.businessId === activeBusiness.id),
      ),
    [activeBusiness, businesses],
  )

  const load = async () => {
    setLoading(true)
    try {
      const [rows, jobs] = await Promise.all([
        services.verificationQueue.listQueue({
          status: tab,
          businessId: activeBusiness?.id ?? null,
          campaignId: campaignId || null,
          minTrust: minTrust ? Number(minTrust) : null,
          maxTrust: maxTrust ? Number(maxTrust) : null,
        }),
        services.verificationQueue.listBatchJobs(),
      ])
      setLeads(rows)
      setBatches(jobs.slice(0, 8))
      if (campaignId) {
        const report = await services.dataQuality.forCampaign(campaignId)
        setQualityReport(report)
      } else {
        setQualityReport(null)
      }
    } catch (error) {
      const safe = toUserSafeError(error)
      push({ title: safe.title, description: safe.message, tone: 'error' })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, activeBusiness?.id, campaignId, minTrust, maxTrust])

  const toggle = (id: string) => {
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
  }

  const verifySelected = async (reverify = false) => {
    if (!selected.length) return
    setBusy(true)
    try {
      if (reverify) {
        for (const id of selected) {
          await services.verificationQueue.reverifyLead(id)
        }
      } else {
        await services.verificationQueue.verifyBulk({
          leadIds: selected,
          businessId: activeBusiness?.id ?? null,
          campaignId: campaignId || null,
        })
      }
      push({
        title: 'Verification completed',
        description: `${selected.length} lead(s) processed. Results are evidence-based — not “genuine” claims.`,
        tone: 'success',
      })
      setSelected([])
      await load()
    } catch (error) {
      const safe = toUserSafeError(error)
      push({ title: safe.title, description: safe.message, tone: 'error' })
    } finally {
      setBusy(false)
    }
  }

  const verifyCampaign = async () => {
    if (!campaignId) return
    setBusy(true)
    try {
      await services.verificationQueue.enqueueCampaign(campaignId)
      push({
        title: 'Campaign verification completed',
        description: 'Processed pending/expired leads for this campaign.',
        tone: 'success',
      })
      await load()
    } catch (error) {
      const safe = toUserSafeError(error)
      push({ title: safe.title, description: safe.message, tone: 'error' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      <PageHeader
        title="Lead Verification"
        description="Evidence-based verification and trust scoring. Discovery, verification, and AI qualification remain separate stages."
        actions={
          can('lead.verify') ? (
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                loading={busy}
                disabled={!selected.length}
                onClick={() => void verifySelected(false)}
              >
                Verify Selected
              </Button>
              <Button
                size="sm"
                variant="secondary"
                loading={busy}
                disabled={!selected.length}
                onClick={() => void verifySelected(true)}
              >
                Reverify Selected
              </Button>
              <Button
                size="sm"
                variant="secondary"
                loading={busy}
                disabled={!campaignId}
                onClick={() => void verifyCampaign()}
              >
                Verify Campaign Leads
              </Button>
            </div>
          ) : null
        }
      />

      <div className="mb-4 flex flex-wrap gap-2">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            className={cn(
              'rounded-lg px-3 py-1.5 text-sm font-medium',
              tab === t.id ? 'bg-brand-700 text-white' : 'bg-ink-100 text-ink-700 hover:bg-ink-200',
            )}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      <Card className="mb-4">
        <CardBody className="flex flex-wrap items-end gap-3 text-sm">
          <label className="flex flex-col gap-1">
            <span className="text-ink-500">Campaign</span>
            <select
              className="rounded-lg border border-ink-200 px-2 py-1.5"
              value={campaignId}
              onChange={(e) => setCampaignId(e.target.value)}
            >
              <option value="">All campaigns</option>
              {campaigns.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-ink-500">Trust min</span>
            <input
              type="number"
              min={0}
              max={100}
              className="w-24 rounded-lg border border-ink-200 px-2 py-1.5"
              value={minTrust}
              onChange={(e) => setMinTrust(e.target.value)}
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-ink-500">Trust max</span>
            <input
              type="number"
              min={0}
              max={100}
              className="w-24 rounded-lg border border-ink-200 px-2 py-1.5"
              value={maxTrust}
              onChange={(e) => setMaxTrust(e.target.value)}
            />
          </label>
        </CardBody>
      </Card>

      {qualityReport ? (
        <Card className="mb-4">
          <CardBody className="text-sm">
            <h3 className="font-semibold text-ink-900">Data quality report</h3>
            <p className="mt-1 text-ink-500">
              Descriptive counts only — not a genuineness claim.
            </p>
            <div className="mt-3 grid gap-2 sm:grid-cols-4">
              <Stat label="Discovered" value={qualityReport.totalDiscovered} />
              <Stat label="Verified" value={qualityReport.verified} />
              <Stat label="Partial" value={qualityReport.partiallyVerified} />
              <Stat label="Unverifiable" value={qualityReport.unverifiable} />
              <Stat label="Expired" value={qualityReport.expired} />
              <Stat label="Duplicate risk high" value={qualityReport.duplicateRiskHigh} />
              <Stat label="Missing contact" value={qualityReport.missingContact} />
              <Stat label="Missing website" value={qualityReport.missingWebsite} />
            </div>
          </CardBody>
        </Card>
      ) : null}

      {batches.length ? (
        <Card className="mb-4">
          <CardBody className="text-sm">
            <h3 className="font-semibold text-ink-900">Recent batch jobs</h3>
            <ul className="mt-2 space-y-2">
              {batches.map((b) => (
                <li key={b.id} className="flex flex-wrap items-center gap-2 border-b border-ink-50 pb-2">
                  <Badge tone={b.status === 'completed' ? 'success' : 'info'}>{b.status}</Badge>
                  <span>
                    {b.processedCount}/{b.requestedCount} processed · {b.verifiedCount} verified ·{' '}
                    {b.partiallyVerifiedCount} partial · {b.failedCount} failed
                  </span>
                </li>
              ))}
            </ul>
          </CardBody>
        </Card>
      ) : null}

      {loading ? (
        <LoadingState />
      ) : leads.length === 0 ? (
        <EmptyState
          title="No leads in this tab"
          description="Discovered leads appear here after discovery. They are not automatically verified."
        />
      ) : (
        <Card>
          <CardBody className="overflow-x-auto p-0">
            <table className="min-w-full text-left text-sm">
              <thead className="border-b border-ink-100 bg-ink-50/80 text-ink-500">
                <tr>
                  <th className="px-4 py-3 font-medium">
                    <span className="sr-only">Select</span>
                  </th>
                  <th className="px-4 py-3 font-medium">Lead</th>
                  <th className="px-4 py-3 font-medium">Source</th>
                  <th className="px-4 py-3 font-medium">Trust Score</th>
                  <th className="px-4 py-3 font-medium">Verification</th>
                  <th className="px-4 py-3 font-medium">Quality Score</th>
                  <th className="px-4 py-3 font-medium">Last Verified</th>
                </tr>
              </thead>
              <tbody>
                {leads.map((lead) => (
                  <tr key={lead.id} className="border-b border-ink-50">
                    <td className="px-4 py-3">
                      <input
                        type="checkbox"
                        checked={selected.includes(lead.id)}
                        onChange={() => toggle(lead.id)}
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
                    </td>
                    <td className="px-4 py-3 text-ink-600">{lead.sourceProvider}</td>
                    <td className="px-4 py-3 text-ink-700">
                      {lead.trustScore != null ? `${lead.trustScore}/100` : '—'}
                    </td>
                    <td className="px-4 py-3">
                      <VerificationStatusBadge status={lead.verificationStatus} />
                    </td>
                    <td className="px-4 py-3 text-ink-600">
                      {lead.qualityScore != null ? `${lead.qualityScore}/100` : '—'}
                    </td>
                    <td className="px-4 py-3 text-ink-500">
                      {lead.lastVerifiedAt
                        ? new Date(lead.lastVerifiedAt).toLocaleString()
                        : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardBody>
        </Card>
      )}
    </div>
  )
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg bg-ink-50 px-3 py-2">
      <div className="text-xs text-ink-500">{label}</div>
      <div className="text-lg font-semibold text-ink-900">{value}</div>
    </div>
  )
}
