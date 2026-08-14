import { useEffect, useState } from 'react'
import { Button, Card, CardBody, Textarea, useToast } from '@/components/ui'
import { useAuth } from '@/hooks/useAuth'
import { services } from '@/services'
import type {
  Lead,
  LeadQualificationHistory,
  LeadQualificationResult,
  LeadReview,
  ReviewDecision,
} from '@/types'
import { toUserSafeError } from '@/lib/errors'
import { cn } from '@/lib/cn'

const DISCLAIMER =
  'Lead Quality Score is an internal relevance and data-quality indicator. It does not guarantee customer interest, purchase intent or conversion.'

function classificationLabel(value: string | null | undefined) {
  if (!value || value === 'not_scored') return 'Not scored'
  return value.replace(/_/g, ' ')
}

export function LeadQualificationPanel({
  lead,
  onUpdated,
}: {
  lead: Lead
  onUpdated?: (lead: Lead) => void
}) {
  const { can } = useAuth()
  const { push } = useToast()
  const [result, setResult] = useState<LeadQualificationResult | null>(null)
  const [history, setHistory] = useState<LeadQualificationHistory[]>([])
  const [reviews, setReviews] = useState<LeadReview[]>([])
  const [busy, setBusy] = useState(false)
  const [decision, setDecision] = useState<ReviewDecision>('accept')
  const [note, setNote] = useState('')

  const load = async () => {
    const [r, h, rev] = await Promise.all([
      services.qualification.getResult(lead.id),
      services.qualification.listHistory(lead.id),
      services.qualification.listReviews(lead.id),
    ])
    setResult(r)
    setHistory(h)
    setReviews(rev)
  }

  useEffect(() => {
    void load().catch(() => undefined)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lead.id, lead.qualityScore, lead.qualificationStatus])

  const runQualify = async () => {
    setBusy(true)
    try {
      const next = result
        ? await services.qualification.requalifyLead(lead.id)
        : await services.qualification.qualifyLead(lead.id)
      setResult(next)
      const updated = await services.leadService.getLead(lead.id)
      onUpdated?.(updated)
      await load()
      push({ title: 'AI qualification complete', tone: 'success' })
    } catch (error) {
      const safe = toUserSafeError(error)
      push({ title: safe.title, description: safe.message, tone: 'error' })
    } finally {
      setBusy(false)
    }
  }

  const submitReview = async () => {
    setBusy(true)
    try {
      await services.qualification.submitReview({
        leadId: lead.id,
        decision,
        note,
      })
      setNote('')
      await load()
      push({ title: 'Review saved (AI result preserved)', tone: 'success' })
    } catch (error) {
      const safe = toUserSafeError(error)
      push({ title: safe.title, description: safe.message, tone: 'error' })
    } finally {
      setBusy(false)
    }
  }

  const breakdown = result?.scoreBreakdown

  return (
    <div className="space-y-4 text-sm">
      <div className="flex flex-wrap items-end gap-4">
        <div>
          <p className="text-ink-500">Lead Quality</p>
          <p className="font-display text-3xl font-semibold text-ink-950">
            {result?.qualityScore != null ? `${result.qualityScore}/100` : '—'}
          </p>
        </div>
        <div>
          <p className="text-ink-500">Trust Score</p>
          <p className="font-semibold">
            {lead.trustScore != null
              ? `${lead.trustScore}/100`
              : result?.trustScoreSnapshot != null
                ? `${result.trustScoreSnapshot}/100`
                : '—'}
          </p>
          <p className="text-[11px] text-ink-400">Separate from quality</p>
        </div>
        <div>
          <p className="text-ink-500">Intent</p>
          <p className="font-semibold">
            {result?.intentScore != null ? `${result.intentScore}/100` : 'N/A'}
          </p>
        </div>
        <div>
          <p className="text-ink-500">Confidence</p>
          <p className="font-semibold">
            {result?.confidence != null ? `${result.confidence}/100` : 'N/A'}
          </p>
        </div>
        <div>
          <p className="text-ink-500">Priority</p>
          <p className="font-semibold">{result?.priority ?? lead.priority ?? '—'}</p>
        </div>
        <div>
          <p className="text-ink-500">AI class</p>
          <p className="font-semibold">{result?.aiClassification ?? '—'}</p>
        </div>
        <div>
          <p className="text-ink-500">Classification</p>
          <p className="font-semibold capitalize">
            {classificationLabel(result?.qualityClassification ?? lead.qualityClassification)}
          </p>
        </div>
        <div>
          <p className="text-ink-500">Qualification</p>
          <p className="font-semibold capitalize">
            {(result?.qualificationStatus ?? lead.qualificationStatus ?? 'not scored').replace(
              /_/g,
              ' ',
            )}
          </p>
        </div>
        <div>
          <p className="text-ink-500">Relevance</p>
          <p className="font-semibold">
            {result?.relevanceScore != null ? `${result.relevanceScore}/100` : 'N/A'}
          </p>
        </div>
      </div>

      <p className="text-xs text-ink-500" title={DISCLAIMER}>
        {DISCLAIMER}
      </p>

      {result ? (
        <div className="rounded-xl border border-ink-100 bg-ink-50 px-4 py-3">
          <h3 className="font-semibold text-ink-900">Why this lead</h3>
          <p className="mt-1 text-ink-700">{result.reasoningSummary}</p>
          <p className="mt-2 text-ink-600">
            <strong>Recommendation:</strong> {result.recommendation}
          </p>
          <p className="mt-2 text-xs text-ink-400">
            Provider: {result.provider} · Model: {result.model ?? '—'} · Prompt:{' '}
            {result.promptVersion}
            {result.targetingVersionId
              ? ` · Targeting: ${result.targetingVersionId}`
              : ''}
          </p>
        </div>
      ) : (
        <p className="text-ink-500">
          Not scored yet. Run AI qualification explicitly — pages and filters never auto-call AI.
        </p>
      )}

      {can('lead.qualify') ? (
        <Button size="sm" loading={busy} onClick={() => void runQualify()}>
          {result ? 'Re-analyze' : 'AI Qualify'}
        </Button>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-3">
        <SignalCard title="Matched" items={result?.matchedCriteria ?? []} prefix="✓" />
        <SignalCard title="Unmatched" items={result?.unmatchedCriteria ?? []} prefix="✕" />
        <SignalCard title="Unknown" items={result?.unknownSignals ?? []} prefix="?" />
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <SignalCard title="Positive signals" items={result?.positiveSignals ?? []} prefix="+" />
        <SignalCard title="Negative signals" items={result?.negativeSignals ?? []} prefix="−" />
      </div>

      {breakdown ? (
        <Card>
          <CardBody>
            <h3 className="font-semibold text-ink-900">Score breakdown</h3>
            <ul className="mt-3 space-y-2">
              {(
                [
                  ['Verification', breakdown.verification],
                  ['Relevance', breakdown.relevance],
                  ['Intent', breakdown.intent],
                  ['Data Completeness', breakdown.dataCompleteness],
                  ['Source', breakdown.source],
                ] as const
              ).map(([label, part]) => (
                <li key={label} className="flex items-center justify-between gap-2">
                  <span>{label}</span>
                  <span className="font-medium">
                    {part.earned}/{part.max}
                  </span>
                </li>
              ))}
              <li className="flex items-center justify-between border-t border-ink-100 pt-2 font-semibold">
                <span>Total</span>
                <span>{breakdown.total != null ? `${breakdown.total}/100` : '—'}</span>
              </li>
            </ul>
            {result?.componentBreakdown ? (
              <ul className="mt-4 grid gap-1 border-t border-ink-100 pt-3 text-xs text-ink-600 sm:grid-cols-2">
                <li>Relevance: {result.componentBreakdown.relevance ?? '—'}</li>
                <li>Business fit: {result.componentBreakdown.businessFit ?? '—'}</li>
                <li>Location fit: {result.componentBreakdown.locationFit ?? '—'}</li>
                <li>Verification: {result.componentBreakdown.verification ?? '—'}</li>
                <li>Data completeness: {result.componentBreakdown.dataCompleteness ?? '—'}</li>
                <li>Intent signals: {result.componentBreakdown.intentSignals ?? '—'}</li>
                <li>Risk: {result.componentBreakdown.risk ?? '—'}</li>
              </ul>
            ) : null}
          </CardBody>
        </Card>
      ) : null}

      {can('lead.update') ? (
        <Card>
          <CardBody className="space-y-3">
            <h3 className="font-semibold text-ink-900">Human review</h3>
            <p className="text-xs text-ink-500">
              Reviews are stored separately and do not overwrite the AI result.
            </p>
            <label className="block space-y-1.5">
              <span className="text-sm font-medium text-ink-700">Decision</span>
              <select
                className="h-10 w-full rounded-lg border border-ink-200 px-3 text-sm"
                value={decision}
                onChange={(e) => setDecision(e.target.value as ReviewDecision)}
              >
                <option value="accept">Accept</option>
                <option value="good_lead">Good lead</option>
                <option value="needs_follow_up">Needs follow-up</option>
                <option value="not_relevant">Not relevant</option>
                <option value="reject">Reject</option>
                <option value="bad_lead">Bad lead</option>
              </select>
            </label>
            <Textarea
              label="Note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Optional review note"
            />
            <Button size="sm" variant="secondary" loading={busy} onClick={() => void submitReview()}>
              Save review
            </Button>
            {reviews.length ? (
              <ul className="space-y-2 border-t border-ink-100 pt-3">
                {reviews.map((r) => (
                  <li key={r.id} className="text-ink-600">
                    <span className="font-medium capitalize">{r.decision.replace(/_/g, ' ')}</span>
                    {r.note ? ` — ${r.note}` : ''}
                    <span className="block text-xs text-ink-400">
                      {new Date(r.createdAt).toLocaleString()}
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}
          </CardBody>
        </Card>
      ) : null}

      {history.length ? (
        <Card>
          <CardBody>
            <h3 className="font-semibold text-ink-900">Qualification history</h3>
            <ul className="mt-2 space-y-2">
              {history.map((h) => (
                <li key={h.id} className="border-b border-ink-50 pb-2">
                  <div className="flex flex-wrap gap-2">
                    <span className="font-medium capitalize">
                      {h.qualificationStatus.replace(/_/g, ' ')}
                    </span>
                    <span className="text-ink-500">
                      Quality {h.qualityScore ?? '—'} · {h.provider}/{h.promptVersion}
                    </span>
                  </div>
                  <p className="text-xs text-ink-400">
                    {new Date(h.createdAt).toLocaleString()}
                    {h.targetingVersionId ? ` · targeting ${h.targetingVersionId}` : ''}
                  </p>
                </li>
              ))}
            </ul>
          </CardBody>
        </Card>
      ) : null}
    </div>
  )
}

function SignalCard({
  title,
  items,
  prefix,
}: {
  title: string
  items: string[]
  prefix: string
}) {
  return (
    <Card>
      <CardBody>
        <h3 className="font-semibold text-ink-900">{title}</h3>
        <ul className="mt-2 space-y-1 text-ink-700">
          {items.length ? (
            items.map((item) => (
              <li key={item} className={cn('capitalize')}>
                {prefix} {item}
              </li>
            ))
          ) : (
            <li className="text-ink-400">—</li>
          )}
        </ul>
      </CardBody>
    </Card>
  )
}

export { DISCLAIMER as QUALITY_SCORE_DISCLAIMER }
