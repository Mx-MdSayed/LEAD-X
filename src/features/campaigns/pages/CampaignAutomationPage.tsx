import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { PageHeader } from '@/components/common/PageHeader'
import {
  Button,
  Card,
  CardBody,
  ErrorState,
  Input,
  LoadingState,
  useToast,
} from '@/components/ui'
import { services } from '@/services'
import { schedulerAdminConfig } from '@/config/scheduler'
import type { Campaign, CampaignAutomationSettings, CampaignExclusion } from '@/types'
import { toUserSafeError } from '@/lib/errors'
import { seedData } from '@/data/seed'

/**
 * /app/campaigns/:campaignId/automation — automation settings (Prompt 13).
 */
export function CampaignAutomationPage() {
  const { campaignId = '' } = useParams()
  const { push } = useToast()
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [running, setRunning] = useState(false)
  const [campaign, setCampaign] = useState<Campaign | null>(null)
  const [settings, setSettings] = useState<CampaignAutomationSettings | null>(null)
  const [exclusions, setExclusions] = useState<CampaignExclusion[]>([])
  const [error, setError] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    setError(false)
    try {
      const [s, ex] = await Promise.all([
        services.automation.getSettings(campaignId),
        services.automation.listExclusions(campaignId),
      ])
      const c = seedData.campaigns.find((x) => x.id === campaignId) ?? null
      setCampaign(c)
      setSettings(s)
      setExclusions(ex)
    } catch {
      setError(true)
    } finally {
      setLoading(false)
    }
  }, [campaignId])

  useEffect(() => {
    void load()
  }, [load])

  const save = async () => {
    if (!settings) return
    setSaving(true)
    try {
      const updated = await services.automation.updateSettings(campaignId, {
        enabled: settings.enabled,
        frequency: settings.frequency,
        preferredTime: settings.preferredTime,
        timezone: settings.timezone,
        dailyLeadTarget: settings.dailyLeadTarget,
        maxDailyLeads: settings.maxDailyLeads,
        minimumQualityScore: settings.minimumQualityScore,
        minimumTrustScore: settings.minimumTrustScore,
        requireVerification: settings.requireVerification,
        deliveryMode: settings.deliveryMode,
        qualityMode: settings.qualityMode,
        notificationEnabled: settings.notificationEnabled,
        emailDigestEnabled: settings.emailDigestEnabled,
      })
      if (settings.enabled) {
        await services.scheduler.resumeCampaign(campaignId)
      } else {
        await services.scheduler.pauseCampaign(campaignId)
      }
      setSettings(updated)
      push({ title: 'Automation settings saved', tone: 'success' })
      await load()
    } catch (e) {
      push({ title: toUserSafeError(e).message, tone: 'error' })
    } finally {
      setSaving(false)
    }
  }

  const runNow = async () => {
    setRunning(true)
    try {
      const summary = await services.scheduler.runNow(campaignId)
      push({ title: summary.message, tone: 'success' })
      await load()
    } catch (e) {
      push({ title: toUserSafeError(e).message, tone: 'error' })
    } finally {
      setRunning(false)
    }
  }

  if (loading) return <LoadingState />
  if (error || !settings || !campaign) {
    return <ErrorState title="Unable to load automation" message="Campaign not found or access denied." />
  }

  const patch = <K extends keyof CampaignAutomationSettings>(
    key: K,
    value: CampaignAutomationSettings[K],
  ) => setSettings({ ...settings, [key]: value })

  return (
    <div>
      <PageHeader
        title={`Automation · ${campaign.name}`}
        description="Daily targets are goals, not guarantees. Lead availability depends on sources, targeting, verification, and plan limits."
        actions={
          <div className="flex flex-wrap gap-2">
            <Link
              to={`/app/campaigns/${campaignId}`}
              className="inline-flex h-10 items-center rounded-lg border border-ink-200 bg-white px-4 text-sm text-ink-800 hover:bg-ink-50"
            >
              Back to campaign
            </Link>
            <Button variant="outline" onClick={() => void save()} disabled={saving}>
              Save
            </Button>
            <Button onClick={() => void runNow()} disabled={running || campaign.status !== 'active'}>
              {running ? 'Running…' : 'Run Now'}
            </Button>
          </div>
        }
      />

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardBody className="space-y-3">
            <h2 className="font-semibold text-ink-900">Automation status</h2>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={settings.enabled}
                onChange={(e) => patch('enabled', e.target.checked)}
              />
              Automation enabled (ACTIVE campaigns only)
            </label>
            <p className="text-sm text-ink-600">
              Campaign status: <strong>{campaign.status}</strong> · Next run:{' '}
              {campaign.nextRunAt ? new Date(campaign.nextRunAt).toLocaleString() : '—'}
            </p>
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={async () => {
                  await services.scheduler.resumeCampaign(campaignId)
                  patch('enabled', true)
                  push({ title: 'Automation activated', tone: 'success' })
                  await load()
                }}
              >
                Activate
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={async () => {
                  await services.scheduler.pauseCampaign(campaignId)
                  patch('enabled', false)
                  push({ title: 'Automation paused', tone: 'success' })
                  await load()
                }}
              >
                Pause
              </Button>
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardBody className="space-y-3">
            <h2 className="font-semibold text-ink-900">Schedule</h2>
            <label className="block text-sm">
              Frequency
              <select
                className="mt-1 w-full rounded-lg border border-ink-200 px-3 py-2"
                value={settings.frequency}
                onChange={(e) =>
                  patch('frequency', e.target.value as CampaignAutomationSettings['frequency'])
                }
              >
                <option value="DAILY">Daily</option>
                <option value="WEEKLY">Weekly</option>
                <option value="MANUAL">Manual</option>
                <option value="CUSTOM_INTERVAL" disabled>
                  Custom interval (future)
                </option>
              </select>
            </label>
            <label className="block text-sm">
              Preferred time
              <Input
                value={settings.preferredTime}
                onChange={(e) => patch('preferredTime', e.target.value)}
                placeholder="09:00"
              />
            </label>
            <label className="block text-sm">
              Timezone
              <select
                className="mt-1 w-full rounded-lg border border-ink-200 px-3 py-2"
                value={settings.timezone}
                onChange={(e) => patch('timezone', e.target.value)}
              >
                {schedulerAdminConfig.supportedTimezones.map((tz) => (
                  <option key={tz} value={tz}>
                    {tz}
                  </option>
                ))}
              </select>
            </label>
          </CardBody>
        </Card>

        <Card>
          <CardBody className="space-y-3">
            <h2 className="font-semibold text-ink-900">Daily target</h2>
            <p className="text-xs text-ink-500">
              Target is a goal — the system never fabricates leads to fill the gap.
            </p>
            <label className="block text-sm">
              Daily lead target
              <Input
                type="number"
                min={1}
                value={settings.dailyLeadTarget}
                onChange={(e) => patch('dailyLeadTarget', Number(e.target.value) || 1)}
              />
            </label>
            <label className="block text-sm">
              Maximum daily leads (hard cap)
              <Input
                type="number"
                min={1}
                value={settings.maxDailyLeads}
                onChange={(e) => patch('maxDailyLeads', Number(e.target.value) || 1)}
              />
            </label>
            <label className="block text-sm">
              Quality mode
              <select
                className="mt-1 w-full rounded-lg border border-ink-200 px-3 py-2"
                value={settings.qualityMode}
                onChange={(e) =>
                  patch('qualityMode', e.target.value as CampaignAutomationSettings['qualityMode'])
                }
              >
                <option value="QUALITY_FIRST">Quality first</option>
                <option value="BALANCED">Balanced</option>
                <option value="VOLUME_FIRST">Volume first</option>
              </select>
            </label>
          </CardBody>
        </Card>

        <Card>
          <CardBody className="space-y-3">
            <h2 className="font-semibold text-ink-900">Quality & delivery</h2>
            <label className="block text-sm">
              Minimum quality score
              <Input
                type="number"
                value={settings.minimumQualityScore}
                onChange={(e) => patch('minimumQualityScore', Number(e.target.value) || 0)}
              />
            </label>
            <label className="block text-sm">
              Minimum trust score
              <Input
                type="number"
                value={settings.minimumTrustScore}
                onChange={(e) => patch('minimumTrustScore', Number(e.target.value) || 0)}
              />
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={settings.requireVerification}
                onChange={(e) => patch('requireVerification', e.target.checked)}
              />
              Require verification
            </label>
            <label className="block text-sm">
              Delivery mode
              <select
                className="mt-1 w-full rounded-lg border border-ink-200 px-3 py-2"
                value={settings.deliveryMode}
                onChange={(e) =>
                  patch(
                    'deliveryMode',
                    e.target.value as CampaignAutomationSettings['deliveryMode'],
                  )
                }
              >
                <option value="AUTO_DELIVER">Auto deliver</option>
                <option value="REVIEW_FIRST">Review first</option>
              </select>
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={settings.notificationEnabled}
                onChange={(e) => patch('notificationEnabled', e.target.checked)}
              />
              In-app notifications
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={settings.emailDigestEnabled}
                onChange={(e) => patch('emailDigestEnabled', e.target.checked)}
              />
              Daily email digest (when email channel configured)
            </label>
          </CardBody>
        </Card>
      </div>

      <Card className="mt-4">
        <CardBody>
          <h2 className="font-semibold text-ink-900">Do-not-deliver exclusions</h2>
          <p className="mt-1 text-sm text-ink-500">
            Rejected leads, domains, phones, emails, and keywords stay excluded on future runs.
          </p>
          {exclusions.length === 0 ? (
            <p className="mt-3 text-sm text-ink-500">No exclusions yet.</p>
          ) : (
            <ul className="mt-3 space-y-2 text-sm">
              {exclusions.map((ex) => (
                <li key={ex.id} className="rounded-lg border border-ink-100 px-3 py-2">
                  <span className="font-medium">{ex.type}</span>: {ex.value}
                  <span className="text-ink-500"> — {ex.reason}</span>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-3">
            <Link className="text-sm text-brand-700 hover:underline" to="/app/automation/history">
              View automation history →
            </Link>
          </div>
        </CardBody>
      </Card>
    </div>
  )
}
