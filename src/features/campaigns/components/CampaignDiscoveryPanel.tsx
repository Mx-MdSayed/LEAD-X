import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Button,
  Card,
  CardBody,
  ConfirmDialog,
  useToast,
} from '@/components/ui'
import { services } from '@/services'
import type { CampaignListItem, DiscoverySummary } from '@/types'
import { toUserSafeError } from '@/lib/errors'
import { cn } from '@/lib/cn'

type StepKey = 'prepare' | 'search' | 'normalize' | 'dedupe' | 'verify'

const STEPS: Array<{ key: StepKey; label: string }> = [
  { key: 'prepare', label: 'Preparing targeting' },
  { key: 'search', label: 'Searching data source' },
  { key: 'normalize', label: 'Normalizing records' },
  { key: 'dedupe', label: 'Checking duplicates' },
  { key: 'verify', label: 'Preparing verification' },
]

export function CampaignDiscoveryPanel({
  campaign,
  onComplete,
}: {
  campaign: CampaignListItem
  onComplete?: () => void
}) {
  const { push } = useToast()
  const [open, setOpen] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [creditPreview, setCreditPreview] = useState<{
    estimatedCredits: number
    remaining: number | null
    sufficient: boolean
  } | null>(null)
  const [running, setRunning] = useState(false)
  const [activeStep, setActiveStep] = useState<StepKey | null>(null)
  const [doneSteps, setDoneSteps] = useState<StepKey[]>([])
  const [summary, setSummary] = useState<DiscoverySummary | null>(null)
  const [targetingPreview, setTargetingPreview] = useState<Awaited<
    ReturnType<typeof services.smartQuery.preview>
  > | null>(null)

  useEffect(() => {
    if (!open) return
    void services.creditUsage.previewUsage(campaign.tenantId).then(setCreditPreview)
    try {
      setTargetingPreview(services.smartQuery.preview(campaign))
    } catch {
      setTargetingPreview(null)
    }
  }, [open, campaign.tenantId, campaign])

  const resetProgress = () => {
    setActiveStep(null)
    setDoneSteps([])
    setSummary(null)
  }

  const runDiscovery = async () => {
    setConfirmOpen(false)
    setRunning(true)
    resetProgress()
    setActiveStep('prepare')
    try {
      await tick('prepare')
      setActiveStep('search')
      const result = await services.discovery.discoverCampaignLeads(campaign.id)
      await tick('search')
      setActiveStep('normalize')
      await tick('normalize')
      setActiveStep('dedupe')
      await tick('dedupe')
      setActiveStep('verify')
      await tick('verify')
      setSummary(result)
      push({
        title: 'Discovery complete',
        description: `${result.newLeads} newly discovered leads`,
        tone: 'success',
      })
      onComplete?.()
    } catch (error) {
      const safe = toUserSafeError(error)
      push({ title: safe.title, description: safe.message, tone: 'error' })
      if (
        error instanceof Error &&
        'code' in error &&
        (error as { code?: string }).code === 'insufficient_credits'
      ) {
        // CTA via subscription link in panel
      }
    } finally {
      setRunning(false)
      setActiveStep(null)
    }
  }

  async function tick(step: StepKey) {
    setDoneSteps((prev) => (prev.includes(step) ? prev : [...prev, step]))
    await new Promise((r) => setTimeout(r, 180))
  }

  if (campaign.status !== 'active') {
    return (
      <Card>
        <CardBody className="text-sm text-ink-600">
          Find Leads is available for <strong>active</strong> campaigns only. Current status:{' '}
          {campaign.status}.
        </CardBody>
      </Card>
    )
  }

  return (
    <div className="space-y-3">
      {!open ? (
        <Button onClick={() => setOpen(true)}>Find Leads</Button>
      ) : (
        <Card>
          <CardBody className="space-y-4">
            <div>
              <h2 className="text-lg font-semibold text-ink-900">Discovery</h2>
              <p className="mt-1 text-sm text-ink-500">
                LeadX will search configured data sources using this campaign&apos;s targeting.
                Results are validated and deduplicated before becoming available.
              </p>
            </div>

            <dl className="grid gap-2 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-ink-500">Campaign</dt>
                <dd className="font-medium">{campaign.name}</dd>
              </div>
              <div>
                <dt className="text-ink-500">Preferred volume</dt>
                <dd className="font-medium capitalize">
                  {campaign.targeting.dailyLeadPreference} (preference only)
                </dd>
              </div>
              <div>
                <dt className="text-ink-500">Industries</dt>
                <dd className="font-medium">
                  {targetingPreview?.industry.join(', ') ||
                    campaign.targeting.targetIndustries.join(', ') ||
                    '—'}
                </dd>
              </div>
              <div>
                <dt className="text-ink-500">Business types</dt>
                <dd className="font-medium">
                  {targetingPreview?.businessType.join(', ') ||
                    campaign.targeting.targetBusinessTypes.join(', ') ||
                    '—'}
                </dd>
              </div>
              <div>
                <dt className="text-ink-500">Locations</dt>
                <dd className="font-medium">
                  {targetingPreview?.locations.join(', ') ||
                    campaign.targeting.locations.join(', ') ||
                    '—'}
                </dd>
              </div>
              <div>
                <dt className="text-ink-500">Keywords</dt>
                <dd className="font-medium">
                  {targetingPreview?.keywords.slice(0, 6).join(', ') ||
                    campaign.targeting.includeKeywords.slice(0, 5).join(', ') ||
                    '—'}
                </dd>
              </div>
              <div>
                <dt className="text-ink-500">Excluded</dt>
                <dd className="font-medium">
                  {targetingPreview?.excludedKeywords.join(', ') ||
                    campaign.targeting.excludeKeywords.join(', ') ||
                    '—'}
                </dd>
              </div>
              <div>
                <dt className="text-ink-500">Query hash</dt>
                <dd className="font-mono text-xs">
                  {targetingPreview?.query.queryHash ?? '—'}
                </dd>
              </div>
            </dl>
            {targetingPreview?.synonymSuggestions.length ? (
              <p className="text-xs text-ink-500">
                Synonym suggestions (not auto-applied):{' '}
                {targetingPreview.synonymSuggestions
                  .slice(0, 4)
                  .map((s) => `${s.from} → ${s.suggestion}`)
                  .join('; ')}
              </p>
            ) : null}
            <p className="text-sm text-ink-600">
              Estimated credits: {creditPreview?.estimatedCredits ?? '—'}
              {creditPreview?.remaining != null ? ` · ${creditPreview.remaining} remaining` : ''}
            </p>

            {creditPreview && !creditPreview.sufficient ? (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                Insufficient lead credits.{' '}
                <Link to="/app/subscription" className="font-medium underline">
                  View Subscription
                </Link>
              </div>
            ) : null}

            {running || doneSteps.length ? (
              <ol className="space-y-2 text-sm" aria-live="polite">
                {STEPS.map((step) => {
                  const done = doneSteps.includes(step.key)
                  const active = activeStep === step.key
                  return (
                    <li key={step.key} className="flex items-center gap-2">
                      <span
                        className={cn(
                          'flex h-5 w-5 items-center justify-center rounded-full text-[11px]',
                          done && 'bg-brand-600 text-white',
                          active && !done && 'animate-pulse bg-brand-100 text-brand-800',
                          !done && !active && 'bg-ink-100 text-ink-500',
                        )}
                      >
                        {done ? '✓' : active ? '…' : ''}
                      </span>
                      {step.label}
                    </li>
                  )
                })}
              </ol>
            ) : null}

            {summary ? (
              <div className="rounded-xl border border-ink-200 bg-ink-50 p-4 text-sm">
                <p className="font-semibold text-ink-900">Discovery complete</p>
                <ul className="mt-2 grid gap-1 sm:grid-cols-2">
                  <li>Records found: {summary.recordsFound}</li>
                  <li>Normalized: {summary.normalized}</li>
                  <li>Duplicates: {summary.duplicates}</li>
                  <li>Newly discovered leads: {summary.newLeads}</li>
                  <li>Verification: Pending</li>
                  <li>Provider: {summary.provider}</li>
                </ul>
                <p className="mt-2 text-ink-600">{summary.message}</p>
                <Link
                  to="/app/leads"
                  className="mt-3 inline-block text-sm font-medium text-brand-700 hover:underline"
                >
                  View leads
                </Link>
              </div>
            ) : null}

            <div className="flex flex-wrap gap-2">
              <Button
                onClick={() => setConfirmOpen(true)}
                loading={running}
                disabled={running || (creditPreview != null && !creditPreview.sufficient)}
              >
                Start Discovery
              </Button>
              <Button
                variant="outline"
                disabled={running}
                onClick={() => {
                  void (async () => {
                    try {
                      const preview = await services.discovery.previewDiscovery(campaign.id)
                      push({
                        title: 'Preview ready',
                        description: `${preview.recordsFound} provider records identified (not verified).`,
                        tone: 'info',
                      })
                      setSummary({
                        jobId: preview.jobId,
                        recordsFound: preview.recordsFound,
                        normalized: preview.normalized,
                        duplicates: preview.duplicates,
                        newLeads: preview.newLeads,
                        verification: 'pending',
                        provider: preview.provider,
                        preview: true,
                        message: preview.message,
                      })
                    } catch (error) {
                      const safe = toUserSafeError(error)
                      push({ title: safe.title, description: safe.message, tone: 'error' })
                    }
                  })()
                }}
              >
                Preview
              </Button>
              <Button variant="ghost" disabled={running} onClick={() => setOpen(false)}>
                Close
              </Button>
            </div>
          </CardBody>
        </Card>
      )}

      <ConfirmDialog
        open={confirmOpen}
        title="Start discovery?"
        description="LeadX will search configured data sources using this campaign's targeting. Results will be validated and deduplicated before becoming available."
        confirmLabel="Start Discovery"
        loading={running}
        onClose={() => setConfirmOpen(false)}
        onConfirm={() => void runDiscovery()}
      />
    </div>
  )
}
