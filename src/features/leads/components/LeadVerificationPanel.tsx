import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { VerificationStatusBadge } from '@/components/common/StatusBadge'
import { Button, Card, CardBody, useToast } from '@/components/ui'
import { useAuth } from '@/hooks/useAuth'
import { services } from '@/services'
import type {
  Lead,
  LeadDataFreshness,
  LeadVerificationEvidence,
  LeadVerificationHistory,
  LeadVerificationResult,
  LeadVerificationReview,
  LeadVerificationSignal,
  VerificationReviewDecision,
} from '@/types'
import { toUserSafeError } from '@/lib/errors'
import { maskEmail, maskPhone } from '@/lib/privacy'

export function LeadVerificationPanel({
  lead,
  onUpdated,
}: {
  lead: Lead
  onUpdated?: (lead: Lead) => void
}) {
  const { can } = useAuth()
  const { push } = useToast()
  const [result, setResult] = useState<LeadVerificationResult | null>(null)
  const [evidence, setEvidence] = useState<LeadVerificationEvidence[]>([])
  const [signals, setSignals] = useState<LeadVerificationSignal[]>([])
  const [history, setHistory] = useState<LeadVerificationHistory[]>([])
  const [reviews, setReviews] = useState<LeadVerificationReview[]>([])
  const [freshness, setFreshness] = useState<LeadDataFreshness | null>(null)
  const [busy, setBusy] = useState(false)
  const [reviewNotes, setReviewNotes] = useState('')
  const [overrideReason, setOverrideReason] = useState('')

  const load = async () => {
    const [r, e, h, f, s, rev] = await Promise.all([
      services.verificationQueue.getResult(lead.id),
      services.verificationQueue.listEvidence(lead.id),
      services.verificationQueue.listHistory(lead.id),
      services.verificationQueue.getFreshness(lead.id),
      services.verificationQueue.listSignals(lead.id),
      services.verificationReviews.listReviews(lead.id),
    ])
    setResult(r)
    setEvidence(e)
    setHistory(h)
    setFreshness(f)
    setSignals(s)
    setReviews(rev)
  }

  useEffect(() => {
    void load().catch(() => {
      /* ignore */
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lead.id, lead.verificationStatus, lead.trustScore])

  const runVerify = async () => {
    setBusy(true)
    try {
      await services.verificationQueue.reverifyLead(lead.id)
      const updated = await services.leadService.getLead(lead.id)
      onUpdated?.(updated)
      await load()
      push({ title: 'Verification complete', tone: 'success' })
    } catch (error) {
      const safe = toUserSafeError(error)
      push({ title: safe.title, description: safe.message, tone: 'error' })
    } finally {
      setBusy(false)
    }
  }

  const submitReview = async (decision: VerificationReviewDecision) => {
    setBusy(true)
    try {
      await services.verificationReviews.submitReview({
        leadId: lead.id,
        decision,
        notes: reviewNotes,
      })
      await load()
      push({ title: 'Review recorded', tone: 'success' })
      setReviewNotes('')
    } catch (error) {
      const safe = toUserSafeError(error)
      push({ title: safe.title, description: safe.message, tone: 'error' })
    } finally {
      setBusy(false)
    }
  }

  const applyOverride = async () => {
    if (!overrideReason.trim()) {
      push({ title: 'Override reason required', tone: 'error' })
      return
    }
    setBusy(true)
    try {
      await services.verificationReviews.recordOverride({
        leadId: lead.id,
        overrideStatus: 'partially_verified',
        reason: overrideReason,
      })
      const updated = await services.leadService.getLead(lead.id)
      onUpdated?.(updated)
      await load()
      push({
        title: 'Override recorded',
        description: 'Underlying verification signals were not changed.',
        tone: 'success',
      })
      setOverrideReason('')
    } catch (error) {
      const safe = toUserSafeError(error)
      push({ title: safe.title, description: safe.message, tone: 'error' })
    } finally {
      setBusy(false)
    }
  }

  const breakdown = result?.trustBreakdown

  return (
    <div className="space-y-4 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <VerificationStatusBadge status={lead.verificationStatus} />
        {result?.trustScore != null ? (
          <span className="font-medium text-ink-800">Trust Score: {result.trustScore}/100</span>
        ) : (
          <span className="text-ink-500">Trust Score: not available</span>
        )}
        {result?.confidenceScore != null ? (
          <span className="text-ink-600">
            Verification confidence: {result.confidenceScore}/100
          </span>
        ) : null}
        {lead.qualityScore != null ? (
          <span className="text-ink-600">Quality Score: {lead.qualityScore}/100 (separate)</span>
        ) : (
          <span className="text-ink-500">Quality Score: not scored yet</span>
        )}
      </div>

      <p className="text-ink-600 whitespace-pre-line">
        {result?.explanation ??
          'Pending Verification — evidence has not been collected yet. A discovered lead is not automatically verified.'}
      </p>

      <p className="text-xs text-ink-500">
        Trust Score measures data reliability/consistency. It is not conversion probability and is
        not Lead Quality Score. LeadX never claims “genuine” leads without supporting evidence.
      </p>

      {breakdown ? (
        <Card>
          <CardBody>
            <h3 className="font-semibold text-ink-900">Trust Score breakdown</h3>
            <ul className="mt-2 grid gap-1 sm:grid-cols-2">
              <li>Identity: {breakdown.identity ?? '—'}</li>
              <li>Contact: {breakdown.contact ?? '—'}</li>
              <li>Website: {breakdown.website ?? '—'}</li>
              <li>Location: {breakdown.location ?? '—'}</li>
              <li>Freshness: {breakdown.freshness ?? '—'}</li>
              <li>Source reliability: {breakdown.sourceReliability ?? '—'}</li>
              <li>Duplicate risk: {breakdown.duplicateRisk}</li>
            </ul>
          </CardBody>
        </Card>
      ) : null}

      {can('lead.verify') ? (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" loading={busy} onClick={() => void runVerify()}>
            {result ? 'Reverify Lead' : 'Verify Lead'}
          </Button>
          <Link to="/app/verification" className="self-center text-xs text-brand-700 hover:underline">
            Verification queue
          </Link>
          <Link to="/app/subscription" className="self-center text-xs text-brand-700 hover:underline">
            View Subscription
          </Link>
        </div>
      ) : null}

      <Card>
        <CardBody>
          <h3 className="font-semibold text-ink-900">Verification Evidence</h3>
          {signals.length === 0 && evidence.length === 0 ? (
            <p className="mt-2 text-ink-500">No evidence yet.</p>
          ) : (
            <ul className="mt-2 space-y-2">
              {signals.map((s) => (
                <li key={s.id} className="rounded-lg border border-ink-100 px-3 py-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium">
                      {s.status === 'PASS' ? '✓' : s.status === 'FAIL' ? '✗' : '?'}{' '}
                      {s.signalType.replace(/_/g, ' ')}
                    </span>
                    <span className="text-xs uppercase text-ink-500">{s.status}</span>
                  </div>
                  <p className="mt-1 text-ink-600">{s.evidence}</p>
                </li>
              ))}
              {!signals.length
                ? evidence.map((e) => (
                    <li key={e.id} className="rounded-lg border border-ink-100 px-3 py-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-medium">
                          {e.status === 'pass' ? '✓' : e.status === 'fail' ? '✗' : '?'}{' '}
                          {e.checkType.replace(/_/g, ' ')}
                        </span>
                        <span className="text-xs uppercase text-ink-500">{e.status}</span>
                      </div>
                      <p className="mt-1 text-ink-600">{e.evidence}</p>
                    </li>
                  ))
                : null}
            </ul>
          )}
          <p className="mt-3 text-xs text-ink-500">
            Contact (masked): {maskPhone(lead.phone)} · {maskEmail(lead.email)}
          </p>
        </CardBody>
      </Card>

      {can('lead.update') ? (
        <Card>
          <CardBody className="space-y-3">
            <h3 className="font-semibold text-ink-900">Manual review</h3>
            <p className="text-xs text-ink-500">
              Reviews do not overwrite objective verification evidence.
            </p>
            <textarea
              className="w-full rounded-lg border border-ink-200 px-3 py-2 text-sm"
              rows={2}
              placeholder="Review notes"
              value={reviewNotes}
              onChange={(e) => setReviewNotes(e.target.value)}
            />
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" loading={busy} onClick={() => void submitReview('APPROVED')}>
                Approve
              </Button>
              <Button size="sm" variant="secondary" loading={busy} onClick={() => void submitReview('REJECTED')}>
                Reject
              </Button>
              <Button
                size="sm"
                variant="secondary"
                loading={busy}
                onClick={() => void submitReview('NEEDS_REVIEW')}
              >
                Mark Reviewed
              </Button>
              <Button size="sm" variant="secondary" loading={busy} onClick={() => void runVerify()}>
                Request Reverification
              </Button>
            </div>
            {reviews.length ? (
              <ul className="space-y-1 text-xs text-ink-600">
                {reviews.map((r) => (
                  <li key={r.id}>
                    {r.decision} · {new Date(r.createdAt).toLocaleString()}
                    {r.notes ? ` — ${r.notes}` : ''}
                  </li>
                ))}
              </ul>
            ) : null}
            <div className="border-t border-ink-100 pt-3">
              <h4 className="font-medium text-ink-800">Manual override (audited)</h4>
              <input
                className="mt-2 w-full rounded-lg border border-ink-200 px-3 py-2 text-sm"
                placeholder="Override reason (required)"
                value={overrideReason}
                onChange={(e) => setOverrideReason(e.target.value)}
              />
              <Button
                className="mt-2"
                size="sm"
                variant="secondary"
                loading={busy}
                onClick={() => void applyOverride()}
              >
                Record override (partial)
              </Button>
            </div>
          </CardBody>
        </Card>
      ) : null}

      <Card>
        <CardBody>
          <h3 className="font-semibold text-ink-900">History</h3>
          {history.length === 0 ? (
            <p className="mt-2 text-ink-500">No verification history yet.</p>
          ) : (
            <ul className="mt-2 space-y-2">
              {history.map((h) => (
                <li key={h.id} className="border-b border-ink-50 pb-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <VerificationStatusBadge status={h.status} />
                    <span className="text-ink-500">
                      {h.score != null ? `${h.score}/100` : 'no score'} · {h.profile}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-ink-500">
                    {new Date(h.createdAt).toLocaleString()}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>

      {freshness ? (
        <p className="text-xs text-ink-500">
          Freshness: {freshness.freshnessStatus ?? lead.freshnessStatus ?? 'UNKNOWN'} · Last
          verified:{' '}
          {freshness.lastVerifiedAt
            ? new Date(freshness.lastVerifiedAt).toLocaleString()
            : '—'}
          {result?.expiresAt
            ? ` · Expires ${new Date(result.expiresAt).toLocaleDateString()}`
            : ''}
          . Expired verification requires re-verification; leads are not deleted.
        </p>
      ) : null}
    </div>
  )
}
