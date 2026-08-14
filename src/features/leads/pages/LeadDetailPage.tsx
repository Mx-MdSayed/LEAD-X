import { useEffect, useState, type ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import { PageHeader } from '@/components/common/PageHeader'
import {
  LeadStatusBadge,
  VerificationStatusBadge,
} from '@/components/common/StatusBadge'
import {
  Badge,
  Card,
  CardBody,
  ErrorState,
  LoadingState,
} from '@/components/ui'
import { LeadVerificationPanel } from '@/features/leads/components/LeadVerificationPanel'
import { LeadQualificationPanel } from '@/features/leads/components/LeadQualificationPanel'
import { services } from '@/services'
import type { Lead, LeadSourceRecord, LeadVerificationResult } from '@/types'
import { seedData } from '@/data/seed'
import { cn } from '@/lib/cn'

type Tab =
  | 'overview'
  | 'business'
  | 'contact'
  | 'location'
  | 'source'
  | 'campaign'
  | 'verification'
  | 'qualification'
  | 'activity'

export function LeadDetailPage() {
  const { leadId } = useParams()
  const [tab, setTab] = useState<Tab>('overview')
  const [loading, setLoading] = useState(true)
  const [lead, setLead] = useState<Lead | null>(null)
  const [source, setSource] = useState<LeadSourceRecord | null>(null)
  const [verificationResult, setVerificationResult] = useState<LeadVerificationResult | null>(null)
  const [error, setError] = useState(false)

  const [campaignMatches, setCampaignMatches] = useState<
    Awaited<ReturnType<typeof services.leadCampaigns.listForLead>>
  >([])
  const [canonicalSources, setCanonicalSources] = useState<
    Awaited<ReturnType<typeof services.leadSources.listSourcesForLead>>
  >([])

  useEffect(() => {
    void (async () => {
      if (!leadId) return
      setLoading(true)
      setError(false)
      try {
        const [l, s, r, matches, sources] = await Promise.all([
          services.leadService.getLead(leadId),
          services.leadService.getSourceRecord(leadId),
          services.verificationQueue.getResult(leadId),
          services.leadCampaigns.listForLead(leadId).catch(() => []),
          services.leadSources.listSourcesForLead(leadId).catch(() => []),
        ])
        setLead(l)
        setSource(s)
        setVerificationResult(r)
        setCampaignMatches(matches)
        setCanonicalSources(sources)
        void services.delivery.markViewed(leadId).then(setLead).catch(() => undefined)
      } catch {
        setError(true)
        setLead(null)
      } finally {
        setLoading(false)
      }
    })()
  }, [leadId])

  if (loading) return <LoadingState />
  if (error || !lead) {
    return (
      <ErrorState
        title="Lead not found"
        message="This lead is missing or outside your tenant boundary."
        action={
          <Link to="/app/leads" className="text-sm font-medium text-brand-700 hover:underline">
            Back to leads
          </Link>
        }
      />
    )
  }

  const campaign = seedData.campaigns.find((c) => c.id === lead.campaignId)
  const tabs: Array<{ id: Tab; label: string }> = [
    { id: 'overview', label: 'Overview' },
    { id: 'business', label: 'Business' },
    { id: 'contact', label: 'Contact' },
    { id: 'location', label: 'Location' },
    { id: 'source', label: 'Source' },
    { id: 'campaign', label: 'Campaign' },
    { id: 'verification', label: 'Verification' },
    { id: 'qualification', label: 'AI Qualification' },
    { id: 'activity', label: 'Activity' },
  ]

  return (
    <div>
      <PageHeader
        title={lead.businessName}
        description="Discovery is separate from verification, qualification, and scoring."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <LeadStatusBadge status={lead.status} />
            <VerificationStatusBadge status={lead.verificationStatus} />
            {lead.isMock ? <Badge tone="warning">MOCK</Badge> : null}
          </div>
        }
      />

      {lead.isMock ? (
        <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          This is development mock data from {lead.sourceProvider} and must never be treated as a
          real verified lead.
        </div>
      ) : null}

      <div className="mb-4 flex gap-1 overflow-x-auto border-b border-ink-200 pb-px">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            className={cn(
              'whitespace-nowrap rounded-t-lg px-3 py-2 text-sm font-medium',
              tab === t.id
                ? 'bg-white text-brand-800 shadow-[inset_0_-2px_0_0_var(--color-brand-600)]'
                : 'text-ink-500 hover:text-ink-800',
            )}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      <Card>
        <CardBody className="grid gap-3 text-sm sm:grid-cols-2">
          {tab === 'overview' ? (
            <>
              <Field label="Business" value={lead.businessName} />
              <Field label="Industry" value={lead.industry ?? '—'} />
              <Field label="Status" value={lead.status} />
              <Field label="Verification" value={lead.verificationStatus.replace(/_/g, ' ')} />
              <Field
                label="Trust score"
                value={
                  lead.trustScore != null
                    ? `${lead.trustScore}/100 (data reliability — not quality)`
                    : verificationResult?.trustScore != null
                      ? `${verificationResult.trustScore}/100`
                      : '—'
                }
              />
              <Field
                label="Verification confidence"
                value={
                  verificationResult?.confidenceScore != null
                    ? `${verificationResult.confidenceScore}/100`
                    : '—'
                }
              />
              <Field
                label="Lead quality score"
                value={
                  lead.qualityScore != null
                    ? `${lead.qualityScore}/100 (${(lead.qualityClassification ?? 'not_scored').replace(/_/g, ' ')})`
                    : 'Not scored yet'
                }
              />
              <Field
                label="Relevance"
                value={lead.relevanceScore != null ? `${lead.relevanceScore}/100` : 'N/A'}
              />
              <Field
                label="Intent"
                value={lead.intentScore != null ? `${lead.intentScore}/100` : 'N/A'}
              />
              <Field
                label="Qualification"
                value={(lead.qualificationStatus ?? '—').toString().replace(/_/g, ' ')}
              />
              <Field label="Source" value={lead.sourceProvider} />
              <div className="sm:col-span-2">
                <p className="text-ink-500">Campaign matches</p>
                {campaignMatches.length === 0 ? (
                  <p className="font-medium text-ink-900">
                    {campaign?.name ?? 'Primary campaign only'}
                  </p>
                ) : (
                  <ul className="mt-1 space-y-1">
                    {campaignMatches.map((m) => {
                      const c = seedData.campaigns.find((x) => x.id === m.campaignId)
                      return (
                        <li key={m.id} className="font-medium text-ink-900">
                          {c?.name ?? m.campaignId} — Quality{' '}
                          {m.qualityScore != null ? m.qualityScore : '—'}
                        </li>
                      )
                    })}
                  </ul>
                )}
              </div>
              <p className="sm:col-span-2 text-xs text-ink-500">
                Lead Quality Score is an internal relevance and data-quality indicator. It does not
                guarantee customer interest, purchase intent or conversion. Scores are campaign-specific
                when a lead matches multiple campaigns.
              </p>
            </>
          ) : null}
          {tab === 'business' ? (
            <>
              <Field label="Business name" value={lead.businessName} />
              <Field label="Business type" value={lead.businessType ?? '—'} />
              <Field label="Industry" value={lead.industry ?? '—'} />
              <Field
                label="Description"
                value={(lead as { description?: string | null }).description ?? '—'}
              />
            </>
          ) : null}
          {tab === 'contact' ? (
            <>
              <Field label="Contact" value={lead.contactName ?? '—'} />
              <Field label="Email" value={lead.email ?? '—'} />
              <Field label="Phone" value={lead.phone ?? '—'} />
              <Field label="Website" value={lead.website ?? '—'} />
            </>
          ) : null}
          {tab === 'location' ? (
            <>
              <Field label="Address" value={lead.address ?? '—'} />
              <Field label="City" value={lead.city ?? '—'} />
              <Field label="State" value={lead.state ?? '—'} />
              <Field label="Country" value={lead.country ?? '—'} />
              <Field label="Postal code" value={lead.postalCode ?? '—'} />
            </>
          ) : null}
          {tab === 'source' ? (
            <>
              <Field label="Discovered from" value={lead.sourceProvider} />
              <Field label="Source record ID" value={lead.sourceRecordId ?? '—'} />
              <Field label="Source URL" value={lead.sourceUrl ?? '—'} />
              <Field label="Mock" value={lead.isMock ? 'Yes' : 'No'} />
              <Field
                label="First / last seen"
                value={
                  canonicalSources[0]
                    ? `${new Date(canonicalSources[0].firstSeenAt).toLocaleString()} → ${new Date(canonicalSources[0].lastSeenAt).toLocaleString()}`
                    : source
                      ? new Date(source.fetchedAt).toLocaleString()
                      : '—'
                }
              />
              <div className="sm:col-span-2">
                <p className="text-ink-500">Sources</p>
                {canonicalSources.length === 0 ? (
                  <p className="font-medium text-ink-900">{lead.sourceProvider}</p>
                ) : (
                  <ul className="mt-1 space-y-1">
                    {canonicalSources.map((s) => (
                      <li key={s.id} className="font-medium text-ink-900">
                        {s.sourceName}
                        {s.externalId ? ` · ${s.externalId}` : ''}
                        {s.sourceUrl ? ` · ${s.sourceUrl}` : ''}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <p className="sm:col-span-2 text-xs text-ink-500">
                Source attribution supports auditability. Verification and qualification are separate
                steps — discovery does not claim genuineness.
              </p>
            </>
          ) : null}
          {tab === 'campaign' ? (
            <>
              <Field label="Campaign" value={campaign?.name ?? lead.campaignId} />
              <Field
                label="Open campaign"
                value={
                  campaign ? (
                    <Link
                      to={`/app/campaigns/${campaign.id}`}
                      className="text-brand-700 hover:underline"
                    >
                      View campaign
                    </Link>
                  ) : (
                    '—'
                  )
                }
              />
            </>
          ) : null}
          {tab === 'verification' ? (
            <div className="sm:col-span-2">
              <LeadVerificationPanel
                lead={lead}
                onUpdated={(updated) => {
                  setLead(updated)
                  void services.verificationQueue.getResult(updated.id).then(setVerificationResult)
                }}
              />
            </div>
          ) : null}
          {tab === 'qualification' ? (
            <div className="sm:col-span-2">
              <LeadQualificationPanel lead={lead} onUpdated={setLead} />
            </div>
          ) : null}
          {tab === 'activity' ? (
            <p className="sm:col-span-2 text-ink-500">No lead activity events yet.</p>
          ) : null}
        </CardBody>
      </Card>
    </div>
  )
}

function Field({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div>
      <p className="text-ink-500">{label}</p>
      <div className="font-medium text-ink-900 break-all">{value}</div>
    </div>
  )
}
