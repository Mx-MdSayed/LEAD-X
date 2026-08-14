import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { PageHeader } from '@/components/common/PageHeader'
import { CampaignStatusBadge } from '@/components/common/StatusBadge'
import {
  Badge,
  Button,
  Card,
  CardBody,
  EmptyState,
  ErrorState,
  LoadingState,
  useToast,
} from '@/components/ui'
import { CampaignDiscoveryPanel } from '@/features/campaigns/components/CampaignDiscoveryPanel'
import { CampaignSchedulePanel } from '@/features/campaigns/components/CampaignSchedulePanel'
import { useAuth } from '@/hooks/useAuth'
import { services } from '@/services'
import type { CampaignListItem, CampaignTargetingVersion } from '@/types'
import { toUserSafeError } from '@/lib/errors'
import { cn } from '@/lib/cn'

type Tab = 'overview' | 'targeting' | 'leads' | 'analytics' | 'activity' | 'settings'

export function CampaignDetailPage() {
  const { campaignId } = useParams()
  const { can } = useAuth()
  const { push } = useToast()
  const [tab, setTab] = useState<Tab>('overview')
  const [loading, setLoading] = useState(true)
  const [campaign, setCampaign] = useState<CampaignListItem | null>(null)
  const [versions, setVersions] = useState<CampaignTargetingVersion[]>([])
  const [activities, setActivities] = useState<
    Array<{ id: string; type: string; summary: string; createdAt: string }>
  >([])
  const [error, setError] = useState(false)

  const load = async () => {
    if (!campaignId) return
    setLoading(true)
    setError(false)
    try {
      const [c, v, a] = await Promise.all([
        services.campaigns.getCampaign(campaignId),
        services.campaigns.listTargetingVersions(campaignId),
        services.campaigns.listActivities(campaignId),
      ])
      setCampaign(c)
      setVersions(v)
      setActivities(a)
    } catch {
      setError(true)
      setCampaign(null)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [campaignId])

  if (loading) return <LoadingState />
  if (error || !campaign) {
    return (
      <ErrorState
        title="Campaign not found"
        message="This campaign does not exist or is outside your workspace."
        action={
          <Link to="/app/campaigns" className="text-sm font-medium text-brand-700 hover:underline">
            Back to campaigns
          </Link>
        }
      />
    )
  }

  const tabs: Array<{ id: Tab; label: string }> = [
    { id: 'overview', label: 'Overview' },
    { id: 'targeting', label: 'Targeting' },
    { id: 'leads', label: 'Leads' },
    { id: 'analytics', label: 'Analytics' },
    { id: 'activity', label: 'Activity' },
    { id: 'settings', label: 'Settings' },
  ]

  return (
    <div>
      <PageHeader
        title={campaign.name}
        description={campaign.naturalLanguageRequirement}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <CampaignStatusBadge status={campaign.status} />
            {can('campaign.update') && campaign.status !== 'archived' ? (
              <Link to={`/app/campaigns/${campaign.id}/edit`}>
                <Button size="sm">Edit</Button>
              </Link>
            ) : null}
            {can('campaign.pause') && campaign.status === 'active' ? (
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  void services.campaigns
                    .pauseCampaign(campaign.id)
                    .then(load)
                    .catch((error) => {
                      const safe = toUserSafeError(error)
                      push({ title: safe.title, description: safe.message, tone: 'error' })
                    })
                }}
              >
                Pause
              </Button>
            ) : null}
            {can('campaign.resume') && campaign.status === 'paused' ? (
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  void services.campaigns
                    .resumeCampaign(campaign.id)
                    .then(load)
                    .catch((error) => {
                      const safe = toUserSafeError(error)
                      push({ title: safe.title, description: safe.message, tone: 'error' })
                    })
                }}
              >
                Resume
              </Button>
            ) : null}
            {can('lead.discover') && campaign.status === 'active' ? (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  void services.scheduler
                    .runNow(campaign.id)
                    .then((summary) => {
                      push({
                        title: 'Run complete',
                        description: summary.message,
                        tone: summary.status === 'failed' ? 'error' : 'success',
                      })
                      void load()
                    })
                    .catch((error) => {
                      const safe = toUserSafeError(error)
                      push({ title: safe.title, description: safe.message, tone: 'error' })
                    })
                }}
              >
                Run Now
              </Button>
            ) : null}
            {can('lead.discover') && campaign.status === 'active' ? (
              <Button size="sm" variant="outline" onClick={() => setTab('leads')}>
                Find Leads
              </Button>
            ) : null}
          </div>
        }
      />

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

      {tab === 'overview' ? (
        <div className="grid gap-4 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardBody className="space-y-3 text-sm">
              <p className="text-ink-700">{campaign.description || 'No description.'}</p>
              <div className="grid gap-2 sm:grid-cols-2">
                <Field label="Business" value={campaign.businessName} />
                <Field
                  label="Lead types"
                  value={campaign.targeting.targetLeadTypes.join(', ') || '—'}
                />
                <Field
                  label="Industries"
                  value={campaign.targeting.targetIndustries.join(', ') || '—'}
                />
                <Field
                  label="Locations"
                  value={campaign.targeting.locations.join(', ') || '—'}
                />
                <Field
                  label="Daily preference"
                  value={campaign.targeting.dailyLeadPreference}
                />
                <Field
                  label="Schedule"
                  value={
                    campaign.scheduleEnabled
                      ? `${campaign.targeting.discoveryFrequency} · ${campaign.timezone} · ${campaign.preferredRunTime}`
                      : 'Manual'
                  }
                />
                <Field
                  label="Next run"
                  value={
                    campaign.nextRunAt
                      ? new Date(campaign.nextRunAt).toLocaleString()
                      : '—'
                  }
                />
                <Field label="Credits used" value={String(campaign.creditsUsed)} />
              </div>
            </CardBody>
          </Card>
          <Card>
            <CardBody>
              <h2 className="mb-2 font-semibold text-ink-900">Leads</h2>
              <p className="text-2xl font-semibold text-ink-950">{campaign.leadCount}</p>
              <p className="text-sm text-ink-500">
                Verified:{' '}
                {campaign.verifiedLeadCount != null ? campaign.verifiedLeadCount : '—'}
              </p>
              <Link to="/app/leads" className="mt-4 inline-block text-sm font-medium text-brand-700">
                Open lead inbox
              </Link>
            </CardBody>
          </Card>
          <div className="lg:col-span-3">
            <Card>
              <CardBody>
                <h2 className="mb-3 font-semibold text-ink-900">Automatic lead generation</h2>
                <p className="mb-3 text-sm text-ink-600">
                  <Link
                    className="font-medium text-brand-700 hover:underline"
                    to={`/app/campaigns/${campaign.id}/automation`}
                  >
                    Open automation settings
                  </Link>
                  {' · '}
                  <Link className="text-brand-700 hover:underline" to="/app/leads/today">
                    Today&apos;s leads
                  </Link>
                </p>
                <CampaignSchedulePanel campaign={campaign} onUpdated={() => void load()} />
              </CardBody>
            </Card>
          </div>
        </div>
      ) : null}

      {tab === 'targeting' ? (
        <Card>
          <CardBody className="space-y-4 text-sm">
            <section>
              <h2 className="mb-2 font-semibold text-ink-900">Current targeting</h2>
              <div className="flex flex-wrap gap-2">
                {campaign.targeting.includeKeywords.map((k) => (
                  <Badge key={k} tone="brand">
                    {k}
                  </Badge>
                ))}
              </div>
              <p className="mt-3 text-ink-700">{campaign.targeting.idealCustomerProfile}</p>
              <ul className="mt-3 list-disc space-y-1 pl-5 text-ink-700">
                {campaign.targeting.qualificationCriteria.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
            </section>
            <section>
              <h2 className="mb-2 font-semibold text-ink-900">Targeting versions</h2>
              <ul className="space-y-2">
                {versions.map((v) => (
                  <li key={v.id} className="rounded-lg border border-ink-100 px-3 py-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium">Version {v.version}</span>
                      <Badge>{v.source}</Badge>
                    </div>
                    <p className="text-xs text-ink-500">
                      {new Date(v.createdAt).toLocaleString()}
                      {v.note ? ` · ${v.note}` : ''}
                    </p>
                  </li>
                ))}
              </ul>
            </section>
          </CardBody>
        </Card>
      ) : null}

      {tab === 'leads' ? (
        <div className="space-y-4">
          {can('lead.discover') ? (
            <CampaignDiscoveryPanel campaign={campaign} onComplete={() => void load()} />
          ) : null}
          <EmptyState
            title={
              campaign.leadCount
                ? `${campaign.leadCount} leads linked to this campaign`
                : 'No leads discovered yet'
            }
            description="Newly discovered leads appear on the Leads page with verification pending."
            action={
              <Link to="/app/leads">
                <Button variant="outline">Open leads</Button>
              </Link>
            }
          />
        </div>
      ) : null}

      {tab === 'analytics' ? (
        <Card>
          <CardBody>
            <CampaignSchedulePanel campaign={campaign} onUpdated={() => void load()} />
          </CardBody>
        </Card>
      ) : null}

      {tab === 'activity' ? (
        <Card>
          <CardBody>
            {activities.length === 0 ? (
              <EmptyState
                className="border-0 bg-transparent"
                title="No activity yet"
                description="Campaign lifecycle events will appear here."
              />
            ) : (
              <ul className="space-y-3 text-sm">
                {activities.map((a) => (
                  <li key={a.id} className="border-b border-ink-50 pb-2">
                    <p className="font-medium text-ink-900">{a.summary}</p>
                    <p className="text-xs text-ink-500">
                      {a.type} · {new Date(a.createdAt).toLocaleString()}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
      ) : null}

      {tab === 'settings' ? (
        <Card>
          <CardBody className="space-y-4 text-sm text-ink-600">
            <p>
              <strong className="text-ink-900">Auto-discovery:</strong>{' '}
              {campaign.targeting.autoDiscoveryEnabled ? 'Enabled' : 'Disabled'}
            </p>
            <p>
              <strong className="text-ink-900">Discovery frequency:</strong>{' '}
              {campaign.targeting.discoveryFrequency}
            </p>
            <p>
              <strong className="text-ink-900">Timezone:</strong> {campaign.timezone}
            </p>
            <p>
              <strong className="text-ink-900">Preferred run time:</strong>{' '}
              {campaign.preferredRunTime}
            </p>
            <p>
              <strong className="text-ink-900">Schedule enabled:</strong>{' '}
              {campaign.scheduleEnabled ? 'Yes' : 'No'}
            </p>
            <p>
              <strong className="text-ink-900">Priority:</strong> {campaign.priority}
            </p>
            <p>
              Credits are reserved and consumed by the server-side scheduler. Credits are never
              deducted from the frontend.
            </p>
            <CampaignSchedulePanel campaign={campaign} onUpdated={() => void load()} />
          </CardBody>
        </Card>
      ) : null}
    </div>
  )
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-ink-500">{label}</p>
      <p className="font-medium capitalize text-ink-900">{value}</p>
    </div>
  )
}
