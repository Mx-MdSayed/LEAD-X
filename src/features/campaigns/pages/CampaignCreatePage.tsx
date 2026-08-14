import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  Button,
  Card,
  CardBody,
  ConfirmDialog,
  Input,
  Textarea,
  useToast,
} from '@/components/ui'
import { PageHeader } from '@/components/common/PageHeader'
import { CampaignBuilderSteps } from '@/features/campaigns/components/CampaignBuilderSteps'
import {
  TargetingEditor,
  analysisToEditable,
} from '@/features/campaigns/components/TargetingEditor'
import { useAuth } from '@/hooks/useAuth'
import { services } from '@/services'
import { validateRequirementText } from '@/services/ai/aiCampaignBuilderService'
import type { BusinessProfile, CampaignAnalysis, CampaignTargeting } from '@/types'
import { emptyTargeting } from '@/types/campaign'
import { AppError, toUserSafeError } from '@/lib/errors'
import { cn } from '@/lib/cn'

type BuilderMode = 'ai' | 'manual'
type AiStep = 1 | 2 | 3 | 4 | 5 | 6
type ManualStep = 1 | 2 | 3 | 4

export function CampaignCreatePage() {
  const navigate = useNavigate()
  const { businesses, activeBusiness, can } = useAuth()
  const { push } = useToast()

  const [mode, setMode] = useState<BuilderMode>('ai')
  const [step, setStep] = useState<number>(1)
  const [businessId, setBusinessId] = useState(activeBusiness?.id ?? businesses[0]?.id ?? '')
  const [requirement, setRequirement] = useState('')
  const [requirementError, setRequirementError] = useState<string | null>(null)
  const [suggestions, setSuggestions] = useState<string[]>([])
  const [analyzing, setAnalyzing] = useState(false)
  const [analysis, setAnalysis] = useState<CampaignAnalysis | null>(null)
  const [aiFailed, setAiFailed] = useState(false)
  const [campaignName, setCampaignName] = useState('')
  const [description, setDescription] = useState('')
  const [targeting, setTargeting] = useState<CampaignTargeting>(emptyTargeting())
  const [priority, setPriority] = useState<'low' | 'normal' | 'high'>('normal')
  const [submitting, setSubmitting] = useState(false)
  const [regenOpen, setRegenOpen] = useState(false)

  const selectedBusiness = useMemo(
    () => businesses.find((b) => b.id === businessId) ?? null,
    [businesses, businessId],
  )

  if (!can('campaign.create')) {
    return (
      <Card>
        <CardBody>
          <p className="text-sm text-ink-600">You do not have permission to create campaigns.</p>
          <Link to="/app/campaigns" className="mt-3 inline-block text-sm text-brand-700">
            Back to campaigns
          </Link>
        </CardBody>
      </Card>
    )
  }

  if (businesses.length === 0) {
    return (
      <div>
        <PageHeader title="New campaign" />
        <Card>
          <CardBody className="space-y-3">
            <p className="font-medium text-ink-900">Create your business first.</p>
            <p className="text-sm text-ink-600">
              Campaigns must belong to an active business profile.
            </p>
            <Link to="/app/businesses/new">
              <Button>Create Business</Button>
            </Link>
          </CardBody>
        </Card>
      </div>
    )
  }

  const runAnalyze = async () => {
    if (!selectedBusiness) return
    const validation = validateRequirementText(requirement)
    if (!validation.ok) {
      setRequirementError(validation.message ?? 'Please provide more detail')
      setSuggestions(validation.suggestions ?? [])
      return
    }
    setRequirementError(null)
    setSuggestions([])
    setAnalyzing(true)
    setAiFailed(false)
    setStep(3)
    try {
      const result = await services.aiBuilder.analyzeRequirement({
        businessProfile: selectedBusiness,
        naturalLanguageRequirement: requirement,
      })
      setAnalysis(result)
      const editable = analysisToEditable(result)
      setCampaignName(editable.name)
      setTargeting(editable.targeting)
      setStep(4)
      push({
        title: 'AI analysis ready',
        description: 'Review and edit targeting before continuing.',
        tone: 'success',
      })
    } catch (error) {
      setAiFailed(true)
      setStep(2)
      const safe = toUserSafeError(error)
      push({ title: safe.title, description: safe.message, tone: 'error' })
    } finally {
      setAnalyzing(false)
    }
  }

  const runRegenerate = async () => {
    if (!selectedBusiness || !analysis) return
    setRegenOpen(false)
    setAnalyzing(true)
    try {
      const result = await services.aiBuilder.refineCampaign({
        businessProfile: selectedBusiness,
        naturalLanguageRequirement: requirement,
        currentAnalysis: analysis,
      })
      setAnalysis(result)
      const editable = analysisToEditable(result)
      setCampaignName(editable.name)
      setTargeting(editable.targeting)
      push({ title: 'Targeting regenerated', tone: 'info' })
    } catch (error) {
      const safe = toUserSafeError(error)
      push({ title: safe.title, description: safe.message, tone: 'error' })
    } finally {
      setAnalyzing(false)
    }
  }

  const saveCampaign = async (status: 'draft' | 'active') => {
    if (!selectedBusiness) return
    if (!campaignName.trim()) {
      push({ title: 'Campaign name is required', tone: 'error' })
      return
    }
    setSubmitting(true)
    try {
      const created = await services.campaigns.createCampaign({
        businessId: selectedBusiness.id,
        name: campaignName,
        description,
        naturalLanguageRequirement: requirement || campaignName,
        targeting,
        status,
        targetingSource: mode === 'ai' && analysis ? 'ai' : 'manual',
        priority,
      })
      push({
        title: status === 'active' ? 'Campaign activated' : 'Draft saved',
        description: created.name,
        tone: 'success',
      })
      navigate(`/app/campaigns/${created.id}`)
    } catch (error) {
      const safe = toUserSafeError(error)
      push({ title: safe.title, description: safe.message, tone: 'error' })
      if (error instanceof AppError && error.code === 'campaign_limit') {
        navigate('/app/subscription')
      }
    } finally {
      setSubmitting(false)
    }
  }

  const aiStep = step as AiStep
  const manualStep = step as ManualStep

  return (
    <div>
      <PageHeader
        title="AI Campaign Builder"
        description="Describe your lead requirement. LeadX converts it into editable targeting — you stay in control."
        actions={
          <div className="flex gap-2">
            <Button
              size="sm"
              variant={mode === 'ai' ? 'primary' : 'outline'}
              onClick={() => {
                setMode('ai')
                setStep(1)
              }}
            >
              Use AI
            </Button>
            <Button
              size="sm"
              variant={mode === 'manual' ? 'primary' : 'outline'}
              onClick={() => {
                setMode('manual')
                setStep(1)
                setTargeting(emptyTargeting())
                setAnalysis(null)
              }}
            >
              Create manually
            </Button>
          </div>
        }
      />

      <CampaignBuilderSteps current={step} mode={mode} />

      <Card className="max-w-4xl">
        <CardBody>
          {/* Shared: Business selection */}
          {step === 1 ? (
            <BusinessStep
              businesses={businesses}
              businessId={businessId}
              selectedBusiness={selectedBusiness}
              onSelect={setBusinessId}
              onContinue={() => setStep(2)}
            />
          ) : null}

          {/* AI flow */}
          {mode === 'ai' && aiStep === 2 ? (
            <RequirementStep
              requirement={requirement}
              error={requirementError}
              suggestions={suggestions}
              analyzing={analyzing}
              aiFailed={aiFailed}
              onChange={setRequirement}
              onBack={() => setStep(1)}
              onAnalyze={() => void runAnalyze()}
              onManual={() => {
                setMode('manual')
                setStep(2)
                setAiFailed(false)
              }}
              onRetry={() => void runAnalyze()}
            />
          ) : null}

          {mode === 'ai' && aiStep === 3 ? (
            <div className="space-y-4 py-8 text-center" role="status" aria-live="polite">
              <div className="mx-auto h-10 w-10 animate-spin rounded-full border-2 border-ink-200 border-t-brand-600" />
              <p className="font-medium text-ink-900">Analyzing your requirement…</p>
              <p className="text-sm text-ink-500">Building structured targeting criteria</p>
            </div>
          ) : null}

          {mode === 'ai' && aiStep === 4 ? (
            <div className="space-y-4">
              <h2 className="text-lg font-semibold text-ink-900">AI targeting result</h2>
              <TargetingEditor
                targeting={targeting}
                onChange={setTargeting}
                analysisSummary={analysis?.campaignSummary}
                campaignName={campaignName}
                onCampaignNameChange={setCampaignName}
              />
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" onClick={() => setStep(2)}>
                  Back
                </Button>
                {analysis ? (
                  <Button
                    variant="ghost"
                    onClick={() => {
                      const editable = analysisToEditable(analysis)
                      setCampaignName(editable.name)
                      setTargeting(editable.targeting)
                      push({ title: 'Reset to last AI result', tone: 'info' })
                    }}
                  >
                    Reset
                  </Button>
                ) : null}
                <Button variant="outline" onClick={() => setRegenOpen(true)} disabled={analyzing}>
                  Regenerate with AI
                </Button>
                <Button onClick={() => setStep(5)}>Continue</Button>
              </div>
            </div>
          ) : null}

          {mode === 'ai' && aiStep === 5 ? (
            <SettingsStep
              description={description}
              setDescription={setDescription}
              targeting={targeting}
              setTargeting={setTargeting}
              priority={priority}
              setPriority={setPriority}
              onBack={() => setStep(4)}
              onContinue={() => setStep(6)}
            />
          ) : null}

          {mode === 'ai' && aiStep === 6 ? (
            <PreviewStep
              business={selectedBusiness}
              campaignName={campaignName}
              requirement={requirement}
              targeting={targeting}
              submitting={submitting}
              onBack={() => setStep(5)}
              onSaveDraft={() => void saveCampaign('draft')}
              onActivate={() => void saveCampaign('active')}
            />
          ) : null}

          {/* Manual flow */}
          {mode === 'manual' && manualStep === 2 ? (
            <div className="space-y-4">
              <h2 className="text-lg font-semibold text-ink-900">Manual targeting</h2>
              <Textarea
                label="Requirement (optional notes)"
                value={requirement}
                onChange={(e) => setRequirement(e.target.value)}
                placeholder="Describe what you want this campaign to find…"
              />
              <TargetingEditor
                targeting={targeting}
                onChange={setTargeting}
                campaignName={campaignName}
                onCampaignNameChange={setCampaignName}
              />
              <div className="flex gap-2">
                <Button variant="outline" onClick={() => setStep(1)}>
                  Back
                </Button>
                <Button
                  onClick={() => {
                    if (!campaignName.trim() || !targeting.targetLeadTypes.length) {
                      push({
                        title: 'Add a campaign name and at least one lead type',
                        tone: 'error',
                      })
                      return
                    }
                    setStep(3)
                  }}
                >
                  Continue
                </Button>
              </div>
            </div>
          ) : null}

          {mode === 'manual' && manualStep === 3 ? (
            <SettingsStep
              description={description}
              setDescription={setDescription}
              targeting={targeting}
              setTargeting={setTargeting}
              priority={priority}
              setPriority={setPriority}
              onBack={() => setStep(2)}
              onContinue={() => setStep(4)}
            />
          ) : null}

          {mode === 'manual' && manualStep === 4 ? (
            <PreviewStep
              business={selectedBusiness}
              campaignName={campaignName}
              requirement={requirement}
              targeting={targeting}
              submitting={submitting}
              onBack={() => setStep(3)}
              onSaveDraft={() => void saveCampaign('draft')}
              onActivate={() => void saveCampaign('active')}
            />
          ) : null}
        </CardBody>
      </Card>

      <ConfirmDialog
        open={regenOpen}
        title="Regenerate targeting?"
        description="Regenerating may replace the current AI-generated targeting. Your manual changes may be lost."
        confirmLabel="Regenerate"
        onClose={() => setRegenOpen(false)}
        onConfirm={() => void runRegenerate()}
      />
    </div>
  )
}

function BusinessStep({
  businesses,
  businessId,
  selectedBusiness,
  onSelect,
  onContinue,
}: {
  businesses: BusinessProfile[]
  businessId: string
  selectedBusiness: BusinessProfile | null
  onSelect: (id: string) => void
  onContinue: () => void
}) {
  return (
    <div className="space-y-4">
      <h2 className="text-lg font-semibold text-ink-900">Select business</h2>
      <label className="block space-y-1.5">
        <span className="text-sm font-medium text-ink-700">Business</span>
        <select
          className="h-10 w-full rounded-lg border border-ink-200 px-3 text-sm"
          value={businessId}
          onChange={(e) => onSelect(e.target.value)}
        >
          {businesses.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
      </label>
      {selectedBusiness ? (
        <div className="rounded-xl border border-ink-100 bg-ink-50 px-4 py-3 text-sm">
          <p>
            <strong>Industry:</strong> {selectedBusiness.industry}
          </p>
          <p className="mt-1">
            <strong>Type:</strong> {selectedBusiness.businessType}
          </p>
          {selectedBusiness.products.length ? (
            <p className="mt-1">
              <strong>Products:</strong> {selectedBusiness.products.join(', ')}
            </p>
          ) : null}
          {selectedBusiness.services.length ? (
            <p className="mt-1">
              <strong>Services:</strong> {selectedBusiness.services.join(', ')}
            </p>
          ) : null}
        </div>
      ) : null}
      <Button disabled={!businessId} onClick={onContinue}>
        Continue
      </Button>
    </div>
  )
}

function RequirementStep({
  requirement,
  error,
  suggestions,
  analyzing,
  aiFailed,
  onChange,
  onBack,
  onAnalyze,
  onManual,
  onRetry,
}: {
  requirement: string
  error: string | null
  suggestions: string[]
  analyzing: boolean
  aiFailed: boolean
  onChange: (value: string) => void
  onBack: () => void
  onAnalyze: () => void
  onManual: () => void
  onRetry: () => void
}) {
  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold text-ink-900">What leads are you looking for?</h2>
        <p className="mt-1 text-sm text-ink-500">
          You can write naturally. LeadX AI will convert your requirement into targeting criteria.
        </p>
      </div>
      <Textarea
        label="Lead requirement"
        className="min-h-40"
        placeholder="Describe the customers or businesses you want to find..."
        value={requirement}
        onChange={(e) => onChange(e.target.value)}
        error={error ?? undefined}
      />
      {suggestions.length ? (
        <ul className="list-disc space-y-1 pl-5 text-sm text-ink-600">
          {suggestions.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ul>
      ) : null}
      {aiFailed ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          We couldn&apos;t analyze your requirement right now.
          <div className="mt-2 flex gap-2">
            <Button size="sm" variant="outline" onClick={onRetry}>
              Retry
            </Button>
            <Button size="sm" onClick={onManual}>
              Continue Manually
            </Button>
          </div>
        </div>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={onBack} disabled={analyzing}>
          Back
        </Button>
        <Button onClick={onAnalyze} loading={analyzing} disabled={analyzing}>
          Analyze with AI
        </Button>
        <Button variant="ghost" onClick={onManual} disabled={analyzing}>
          Create manually
        </Button>
      </div>
      {analyzing ? (
        <p className="text-sm text-ink-500" role="status">
          Analyzing… please wait.
        </p>
      ) : null}
    </div>
  )
}

function SettingsStep({
  description,
  setDescription,
  targeting,
  setTargeting,
  priority,
  setPriority,
  onBack,
  onContinue,
}: {
  description: string
  setDescription: (v: string) => void
  targeting: CampaignTargeting
  setTargeting: (t: CampaignTargeting) => void
  priority: 'low' | 'normal' | 'high'
  setPriority: (p: 'low' | 'normal' | 'high') => void
  onBack: () => void
  onContinue: () => void
}) {
  return (
    <div className="space-y-4">
      <h2 className="text-lg font-semibold text-ink-900">Campaign settings</h2>
      <Textarea
        label="Description"
        value={description}
        onChange={(e) => setDescription(e.target.value)}
      />
      <div className="space-y-1.5">
        <label className="block text-sm font-medium text-ink-700">
          Preferred daily lead volume
        </label>
        <p className="text-xs text-ink-500">
          This is a preference, not a guaranteed number of leads.
        </p>
        <div className="flex flex-wrap gap-2">
          {(['low', 'standard', 'high', 'custom'] as const).map((level) => (
            <button
              key={level}
              type="button"
              className={cn(
                'rounded-lg border px-3 py-2 text-sm capitalize',
                targeting.dailyLeadPreference === level
                  ? 'border-brand-500 bg-brand-50 text-brand-900'
                  : 'border-ink-200',
              )}
              onClick={() =>
                setTargeting({
                  ...targeting,
                  dailyLeadPreference: level,
                })
              }
            >
              {level}
            </button>
          ))}
        </div>
        {targeting.dailyLeadPreference === 'custom' ? (
          <Input
            label="Custom preference (optional number)"
            type="number"
            min={1}
            value={targeting.customDailyLeadPreference ?? ''}
            onChange={(e) =>
              setTargeting({
                ...targeting,
                customDailyLeadPreference: e.target.value ? Number(e.target.value) : null,
              })
            }
          />
        ) : null}
      </div>
      <div className="space-y-1.5">
        <label className="block text-sm font-medium text-ink-700">Priority</label>
        <select
          className="h-10 w-full rounded-lg border border-ink-200 px-3 text-sm"
          value={priority}
          onChange={(e) => setPriority(e.target.value as 'low' | 'normal' | 'high')}
        >
          <option value="low">Low</option>
          <option value="normal">Normal</option>
          <option value="high">High</option>
        </select>
      </div>
      <label className="flex items-center gap-2 text-sm text-ink-700">
        <input
          type="checkbox"
          checked={targeting.autoDiscoveryEnabled}
          onChange={(e) =>
            setTargeting({ ...targeting, autoDiscoveryEnabled: e.target.checked })
          }
        />
        Enable auto-discovery when campaign is active (future jobs)
      </label>
      <div className="space-y-1.5">
        <label className="block text-sm font-medium text-ink-700">Discovery frequency</label>
        <select
          className="h-10 w-full rounded-lg border border-ink-200 px-3 text-sm"
          value={targeting.discoveryFrequency}
          onChange={(e) =>
            setTargeting({
              ...targeting,
              discoveryFrequency: e.target.value as CampaignTargeting['discoveryFrequency'],
            })
          }
        >
          <option value="manual">Manual</option>
          <option value="daily">Daily (scheduler later)</option>
          <option value="weekly">Weekly (scheduler later)</option>
          <option value="custom">Custom (scheduler later)</option>
        </select>
      </div>
      <div className="flex gap-2">
        <Button variant="outline" onClick={onBack}>
          Back
        </Button>
        <Button onClick={onContinue}>Continue to preview</Button>
      </div>
    </div>
  )
}

function PreviewStep({
  business,
  campaignName,
  requirement,
  targeting,
  submitting,
  onBack,
  onSaveDraft,
  onActivate,
}: {
  business: BusinessProfile | null
  campaignName: string
  requirement: string
  targeting: CampaignTargeting
  submitting: boolean
  onBack: () => void
  onSaveDraft: () => void
  onActivate: () => void
}) {
  return (
    <div className="space-y-4">
      <h2 className="text-lg font-semibold text-ink-900">Campaign preview</h2>
      <div className="rounded-xl border border-ink-200 bg-ink-50 p-4 text-sm">
        <p className="font-display text-xl font-semibold text-ink-950">{campaignName}</p>
        <dl className="mt-4 grid gap-2 sm:grid-cols-2">
          <PreviewField label="Business" value={business?.name ?? '—'} />
          <PreviewField
            label="Target lead"
            value={targeting.targetLeadTypes.join(' / ') || '—'}
          />
          <PreviewField
            label="Industry"
            value={targeting.targetIndustries.join(' / ') || '—'}
          />
          <PreviewField label="Locations" value={targeting.locations.join(', ') || '—'} />
          <PreviewField
            label="Keywords"
            value={targeting.includeKeywords.slice(0, 6).join(', ') || '—'}
          />
          <PreviewField
            label="Qualification"
            value={targeting.qualificationCriteria.slice(0, 3).join('; ') || '—'}
          />
          <PreviewField label="Status" value="Draft (until activated)" />
          <PreviewField
            label="Daily preference"
            value={targeting.dailyLeadPreference}
          />
        </dl>
        {requirement ? (
          <p className="mt-3 text-ink-600">
            <strong>Requirement:</strong> {requirement}
          </p>
        ) : null}
      </div>
      <div className="sticky bottom-0 flex flex-wrap gap-2 border-t border-ink-100 bg-white pt-4">
        <Button variant="outline" onClick={onBack} disabled={submitting}>
          Back
        </Button>
        <Button variant="secondary" loading={submitting} onClick={onSaveDraft}>
          Save Draft
        </Button>
        <Button loading={submitting} onClick={onActivate}>
          Activate Campaign
        </Button>
        <Link to="/app/subscription" className="self-center text-sm text-brand-700 hover:underline">
          View Plans
        </Link>
      </div>
      <p className="text-xs text-ink-500">
        Activation checks subscription campaign limits server-side. Preferred volume is never a
        guarantee.
      </p>
    </div>
  )
}

function PreviewField({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-ink-500">{label}</dt>
      <dd className="font-medium capitalize text-ink-900">{value}</dd>
    </div>
  )
}
