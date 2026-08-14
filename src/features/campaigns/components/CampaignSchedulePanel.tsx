import { useEffect, useMemo, useState } from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { Button, Card, CardBody, Input, useToast } from '@/components/ui'
import { useAuth } from '@/hooks/useAuth'
import { services } from '@/services'
import type {
  Campaign,
  CampaignAnalyticsSummary,
  CampaignDailyStats,
  CampaignRunSummary,
  CampaignScheduleJob,
} from '@/types'
import { toUserSafeError } from '@/lib/errors'
import { targetingSuggestionService } from '@/services/scheduler/targetingSuggestionService'

export function CampaignSchedulePanel({
  campaign,
  onUpdated,
}: {
  campaign: Campaign
  onUpdated?: () => void
}) {
  const { can } = useAuth()
  const { push } = useToast()
  const [busy, setBusy] = useState(false)
  const [analytics, setAnalytics] = useState<CampaignAnalyticsSummary | null>(null)
  const [jobs, setJobs] = useState<CampaignScheduleJob[]>([])
  const [stats, setStats] = useState<CampaignDailyStats[]>([])
  const [chartDays, setChartDays] = useState<7 | 30 | 90>(7)
  const [lastSummary, setLastSummary] = useState<CampaignRunSummary | null>(null)
  const [frequency, setFrequency] = useState(campaign.targeting.discoveryFrequency)
  const [timezone, setTimezone] = useState(campaign.timezone || 'Asia/Kolkata')
  const [runTime, setRunTime] = useState(campaign.preferredRunTime || '09:00')
  const [dailyLimit, setDailyLimit] = useState(String(campaign.dailyLeadLimit ?? 50))

  const load = async () => {
    const [a, j, s] = await Promise.all([
      services.scheduler.getAnalytics(campaign.id),
      services.scheduler.listScheduleJobs(campaign.id),
      services.scheduler.getDailyStats(campaign.id, chartDays),
    ])
    setAnalytics(a)
    setJobs(j)
    setStats(s)
  }

  useEffect(() => {
    void load().catch(() => undefined)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [campaign.id, campaign.nextRunAt, campaign.lastRunAt, chartDays])

  const chartData = useMemo(
    () =>
      stats.map((s) => ({
        date: s.date.slice(5),
        discovered: s.discovered,
        newLeads: s.newLeads,
        verified: s.verified,
        qualified: s.qualified,
      })),
    [stats],
  )

  const saveSchedule = async () => {
    setBusy(true)
    try {
      await services.scheduler.updateSchedule(campaign.id, {
        discoveryFrequency: frequency,
        timezone,
        preferredRunTime: runTime,
        dailyLeadLimit: Number(dailyLimit) || null,
        scheduleEnabled: frequency !== 'manual',
      })
      if (frequency !== 'manual') {
        await services.scheduler.registerCampaign(campaign.id)
      }
      push({ title: 'Schedule updated', tone: 'success' })
      onUpdated?.()
      await load()
    } catch (error) {
      const safe = toUserSafeError(error)
      push({ title: safe.title, description: safe.message, tone: 'error' })
    } finally {
      setBusy(false)
    }
  }

  const runNow = async () => {
    setBusy(true)
    try {
      const summary = await services.scheduler.runNow(campaign.id)
      setLastSummary(summary)
      push({
        title: 'Run complete',
        description: summary.message,
        tone: summary.status === 'failed' ? 'error' : 'success',
      })
      onUpdated?.()
      await load()
    } catch (error) {
      const safe = toUserSafeError(error)
      push({ title: safe.title, description: safe.message, tone: 'error' })
    } finally {
      setBusy(false)
    }
  }

  const suggestions =
    analytics?.zeroResultSuggestion != null
      ? targetingSuggestionService.suggestForZeroResults(campaign)
      : []

  return (
    <div className="space-y-4 text-sm sm:col-span-2">
      <p className="text-ink-600">
        LeadX automatically searches for new matching leads according to your campaign settings and
        available data sources. It does not guarantee a fixed number of leads every day.
      </p>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Status" value={campaign.status} />
        <Stat
          label="Health"
          value={(analytics?.health ?? '—').replace(/_/g, ' ')}
        />
        <Stat
          label="Next run"
          value={
            analytics?.nextRunAt
              ? new Date(analytics.nextRunAt).toLocaleString()
              : '—'
          }
        />
        <Stat
          label="Last run"
          value={
            analytics?.lastRunAt
              ? new Date(analytics.lastRunAt).toLocaleString()
              : '—'
          }
        />
        <Stat label="New leads" value={String(analytics?.totalNew ?? 0)} />
        <Stat label="Verified" value={String(analytics?.totalVerified ?? 0)} />
        <Stat label="Qualified" value={String(analytics?.totalQualified ?? 0)} />
        <Stat
          label="Avg quality"
          value={
            analytics?.averageQualityScore != null
              ? String(analytics.averageQualityScore)
              : '—'
          }
        />
      </div>

      {can('campaign.update') ? (
        <Card>
          <CardBody className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1.5">
              <span className="font-medium text-ink-700">Frequency</span>
              <select
                className="h-10 w-full rounded-lg border border-ink-200 px-3 text-sm"
                value={frequency}
                onChange={(e) =>
                  setFrequency(e.target.value as typeof frequency)
                }
              >
                <option value="manual">Manual</option>
                <option value="daily">Daily</option>
                <option value="weekly">Weekly (architecture ready)</option>
                <option value="custom">Custom (architecture ready)</option>
              </select>
            </label>
            <Input
              label="Timezone (IANA)"
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
              placeholder="Asia/Kolkata"
            />
            <Input
              label="Preferred run time"
              value={runTime}
              onChange={(e) => setRunTime(e.target.value)}
              placeholder="09:00"
            />
            <Input
              label="Daily lead limit (max, not a guarantee)"
              type="number"
              value={dailyLimit}
              onChange={(e) => setDailyLimit(e.target.value)}
            />
            <div className="flex flex-wrap gap-2 sm:col-span-2">
              <Button size="sm" loading={busy} onClick={() => void saveSchedule()}>
                Save schedule
              </Button>
              {can('lead.discover') && campaign.status === 'active' ? (
                <Button
                  size="sm"
                  variant="secondary"
                  loading={busy}
                  onClick={() => void runNow()}
                >
                  Run Now
                </Button>
              ) : null}
              {campaign.scheduleEnabled ? (
                <Button
                  size="sm"
                  variant="outline"
                  loading={busy}
                  onClick={() => {
                    void services.scheduler
                      .pauseSchedule(campaign.id)
                      .then(() => {
                        onUpdated?.()
                        return load()
                      })
                      .catch((error) => {
                        const safe = toUserSafeError(error)
                        push({ title: safe.title, description: safe.message, tone: 'error' })
                      })
                  }}
                >
                  Pause schedule
                </Button>
              ) : (
                <Button
                  size="sm"
                  variant="outline"
                  loading={busy}
                  disabled={campaign.status !== 'active'}
                  onClick={() => {
                    void services.scheduler
                      .resumeSchedule(campaign.id)
                      .then(() => {
                        onUpdated?.()
                        return load()
                      })
                      .catch((error) => {
                        const safe = toUserSafeError(error)
                        push({ title: safe.title, description: safe.message, tone: 'error' })
                      })
                  }}
                >
                  Resume schedule
                </Button>
              )}
            </div>
          </CardBody>
        </Card>
      ) : null}

      {lastSummary ? (
        <Card>
          <CardBody>
            <h3 className="font-semibold text-ink-900">Latest run summary</h3>
            <ul className="mt-2 grid gap-1 sm:grid-cols-2">
              <li>Records found: {lastSummary.recordsFound}</li>
              <li>Duplicates: {lastSummary.duplicates}</li>
              <li>New leads: {lastSummary.newLeads}</li>
              <li>Verified: {lastSummary.verified}</li>
              <li>Qualified: {lastSummary.qualified}</li>
              <li>Credits used: {lastSummary.creditsUsed}</li>
            </ul>
            <p className="mt-2 text-ink-600">{lastSummary.message}</p>
          </CardBody>
        </Card>
      ) : null}

      {suggestions.length ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-amber-950">
          <p className="font-medium">Zero-result guidance</p>
          <p className="mt-1 text-sm">{analytics?.zeroResultSuggestion}</p>
          <ul className="mt-2 list-disc pl-5 text-sm">
            {suggestions.map((s) => (
              <li key={s.code}>{s.message}</li>
            ))}
          </ul>
          <p className="mt-2 text-xs">Suggestions only — targeting is not changed automatically.</p>
        </div>
      ) : null}

      <Card>
        <CardBody>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-semibold text-ink-900">Lead generation (campaign timezone)</h3>
            <div className="flex gap-1">
              {([7, 30, 90] as const).map((d) => (
                <Button
                  key={d}
                  size="sm"
                  variant={chartDays === d ? 'primary' : 'outline'}
                  onClick={() => setChartDays(d)}
                >
                  {d}d
                </Button>
              ))}
            </div>
          </div>
          {chartData.length ? (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="date" />
                  <YAxis allowDecimals={false} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="discovered" name="Found" fill="#64748b" />
                  <Bar dataKey="newLeads" name="New" fill="#0f766e" />
                  <Bar dataKey="verified" name="Verified" fill="#1d4ed8" />
                  <Bar dataKey="qualified" name="Qualified" fill="#b45309" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <p className="text-ink-500">No daily statistics yet. Run discovery to populate charts.</p>
          )}
        </CardBody>
      </Card>

      {jobs.length ? (
        <Card>
          <CardBody>
            <h3 className="font-semibold text-ink-900">Schedule job history</h3>
            <ul className="mt-2 space-y-2">
              {jobs.slice(0, 8).map((j) => (
                <li key={j.id} className="border-b border-ink-50 pb-2">
                  <span className="font-medium capitalize">{j.status}</span>
                  {' · '}
                  New {j.newLeads} · Dup {j.duplicates} · {j.triggeredBy}
                  <span className="block text-xs text-ink-400">
                    {new Date(j.scheduledFor).toLocaleString()}
                    {j.skipReason ? ` · ${j.skipReason}` : ''}
                    {j.targetingVersionId ? ` · targeting ${j.targetingVersionId}` : ''}
                  </span>
                </li>
              ))}
            </ul>
          </CardBody>
        </Card>
      ) : null}
    </div>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-ink-100 bg-ink-50 px-3 py-2">
      <p className="text-xs text-ink-500">{label}</p>
      <p className="font-semibold capitalize text-ink-900">{value}</p>
    </div>
  )
}
