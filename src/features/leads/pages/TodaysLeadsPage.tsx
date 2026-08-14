import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { PageHeader } from '@/components/common/PageHeader'
import {
  QualificationStatusBadge,
  VerificationStatusBadge,
} from '@/components/common/StatusBadge'
import { Badge, Card, CardBody, EmptyState, LoadingState } from '@/components/ui'
import { services } from '@/services'
import type { Lead } from '@/types'

/**
 * /app/leads/today — Today's newly delivered leads (Prompt 13).
 */
export function TodaysLeadsPage() {
  const [params] = useSearchParams()
  const campaignId = params.get('campaignId') ?? undefined
  const [loading, setLoading] = useState(true)
  const [leads, setLeads] = useState<Lead[]>([])
  const [counts, setCounts] = useState({ new: 0, verified: 0, qualified: 0, highQuality: 0 })
  const [message, setMessage] = useState('')
  const [kpis, setKpis] = useState<Awaited<
    ReturnType<typeof services.automation.getDashboardKpis>
  > | null>(null)

  useEffect(() => {
    void (async () => {
      setLoading(true)
      try {
        const [inbox, dash] = await Promise.all([
          services.automation.getTodayInbox(campaignId),
          services.automation.getDashboardKpis(campaignId),
        ])
        setLeads(inbox.leads)
        setCounts(inbox.counts)
        setMessage(inbox.message)
        setKpis(dash)
      } finally {
        setLoading(false)
      }
    })()
  }, [campaignId])

  const sorted = useMemo(
    () =>
      [...leads].sort((a, b) => (b.deliveredAt ?? b.createdAt).localeCompare(a.deliveredAt ?? a.createdAt)),
    [leads],
  )

  if (loading) return <LoadingState />

  return (
    <div>
      <PageHeader
        title="Today's New Leads"
        description="Newly discovered, verified, and qualified leads delivered today. Daily targets are not guarantees."
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="New" value={counts.new} />
        <Stat label="Verified" value={counts.verified} />
        <Stat label="Qualified" value={counts.qualified} />
        <Stat label="High quality" value={counts.highQuality} />
      </div>

      {kpis ? (
        <p className="mb-4 text-sm text-ink-600">
          {kpis.dailyTarget != null
            ? `${kpis.deliveredLeads} / ${kpis.dailyTarget} — ${message}`
            : message}{' '}
          {kpis.nextRunAt ? (
            <span className="text-ink-500">
              Next run: {new Date(kpis.nextRunAt).toLocaleString()}
            </span>
          ) : null}
        </p>
      ) : (
        <p className="mb-4 text-sm text-ink-600">{message}</p>
      )}

      {sorted.length === 0 ? (
        <EmptyState
          title="No new leads today"
          description="Only leads that meet your targeting and quality criteria appear here. Availability depends on sources and limits."
        />
      ) : (
        <Card>
          <CardBody className="overflow-x-auto p-0">
            <table className="min-w-full text-left text-sm">
              <thead className="border-b border-ink-100 bg-ink-50 text-xs uppercase text-ink-500">
                <tr>
                  <th className="px-4 py-3">Lead</th>
                  <th className="px-4 py-3">Business</th>
                  <th className="px-4 py-3">Location</th>
                  <th className="px-4 py-3">Source</th>
                  <th className="px-4 py-3">Trust</th>
                  <th className="px-4 py-3">Quality</th>
                  <th className="px-4 py-3">Verification</th>
                  <th className="px-4 py-3">Priority</th>
                  <th className="px-4 py-3">Received</th>
                </tr>
              </thead>
              <tbody>
                {sorted.map((lead) => (
                  <tr key={lead.id} className="border-b border-ink-50">
                    <td className="px-4 py-3">
                      <Link className="font-medium text-brand-700 hover:underline" to={`/app/leads/${lead.id}`}>
                        {lead.contactName || lead.businessName}
                      </Link>
                      {(lead.qualityScore ?? 0) >= 70 ? (
                        <Badge tone="success" className="ml-2">
                          High Quality
                        </Badge>
                      ) : null}
                    </td>
                    <td className="px-4 py-3">{lead.businessName}</td>
                    <td className="px-4 py-3 text-ink-600">
                      {[lead.city, lead.state, lead.country].filter(Boolean).join(', ') || '—'}
                    </td>
                    <td className="px-4 py-3">{lead.sourceProvider}</td>
                    <td className="px-4 py-3">{lead.trustScore ?? '—'}</td>
                    <td className="px-4 py-3">{lead.qualityScore ?? '—'}</td>
                    <td className="px-4 py-3">
                      <VerificationStatusBadge status={lead.verificationStatus} />
                    </td>
                    <td className="px-4 py-3">
                      {lead.priority ?? '—'}
                      <div className="mt-1">
                        <QualificationStatusBadge status={lead.qualificationStatus} />
                      </div>
                    </td>
                    <td className="px-4 py-3 text-ink-500">
                      {lead.deliveredAt
                        ? new Date(lead.deliveredAt).toLocaleString()
                        : new Date(lead.createdAt).toLocaleString()}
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
    <Card>
      <CardBody>
        <div className="text-xs uppercase tracking-wide text-ink-500">{label}</div>
        <div className="mt-1 text-2xl font-semibold text-ink-900">{value}</div>
      </CardBody>
    </Card>
  )
}
