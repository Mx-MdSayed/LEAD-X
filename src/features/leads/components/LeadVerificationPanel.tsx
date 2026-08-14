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
} from '@/types'
import { toUserSafeError } from '@/lib/errors'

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
  const [history, setHistory] = useState<LeadVerificationHistory[]>([])
  const [freshness, setFreshness] = useState<LeadDataFreshness | null>(null)
  const [busy, setBusy] = useState(false)

  const load = async () => {
    const [r, e, h, f] = await Promise.all([
      services.verificationQueue.getResult(lead.id),
      services.verificationQueue.listEvidence(lead.id),
      services.verificationQueue.listHistory(lead.id),
      services.verificationQueue.getFreshness(lead.id),
    ])
    setResult(r)
    setEvidence(e)
    setHistory(h)
    setFreshness(f)
  }

  useEffect(() => {
    void load().catch(() => {
      /* ignore */
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lead.id, lead.verificationStatus])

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

  return (
    <div className="space-y-4 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <VerificationStatusBadge status={lead.verificationStatus} />
        {result?.confidenceScore != null ? (
          <span className="text-ink-700">
            Verification Confidence: {result.confidenceScore}/100
          </span>
        ) : (
          <span className="text-ink-500">Verification Confidence: not available</span>
        )}
      </div>

      <p className="text-ink-600 whitespace-pre-line">
        {result?.explanation ??
          'Pending Verification — evidence has not been collected yet. A discovered lead is not automatically genuine.'}
      </p>

      <p className="text-xs text-ink-500">
        Verification is not a conversion guarantee. LeadX never claims “100% genuine” or guaranteed
        buyers.
      </p>

      {can('lead.verify') ? (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" loading={busy} onClick={() => void runVerify()}>
            {result ? 'Verify Again' : 'Verify Lead'}
          </Button>
          <Link to="/app/subscription" className="self-center text-xs text-brand-700 hover:underline">
            View Subscription
          </Link>
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-3">
        <Card>
          <CardBody>
            <h3 className="font-semibold text-ink-900">Passed</h3>
            <ul className="mt-2 space-y-1 text-ink-700">
              {(result?.passedChecks ?? []).map((c) => (
                <li key={c}>✓ {c.replace(/_/g, ' ')}</li>
              ))}
              {!result?.passedChecks.length ? <li className="text-ink-400">—</li> : null}
            </ul>
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <h3 className="font-semibold text-ink-900">Failed</h3>
            <ul className="mt-2 space-y-1 text-ink-700">
              {(result?.failedChecks ?? []).map((c) => (
                <li key={c}>✗ {c.replace(/_/g, ' ')}</li>
              ))}
              {!result?.failedChecks.length ? <li className="text-ink-400">—</li> : null}
            </ul>
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <h3 className="font-semibold text-ink-900">Unknown</h3>
            <ul className="mt-2 space-y-1 text-ink-700">
              {(result?.unknownChecks ?? []).map((c) => (
                <li key={c}>• {c.replace(/_/g, ' ')}</li>
              ))}
              {!result?.unknownChecks.length ? <li className="text-ink-400">—</li> : null}
            </ul>
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardBody>
          <h3 className="font-semibold text-ink-900">Evidence</h3>
          {evidence.length === 0 ? (
            <p className="mt-2 text-ink-500">No evidence yet.</p>
          ) : (
            <ul className="mt-2 space-y-2">
              {evidence.map((e) => (
                <li key={e.id} className="rounded-lg border border-ink-100 px-3 py-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium">{e.checkType.replace(/_/g, ' ')}</span>
                    <span className="text-xs uppercase text-ink-500">{e.status}</span>
                  </div>
                  <p className="mt-1 text-ink-600">{e.evidence}</p>
                  <p className="mt-1 text-xs text-ink-400">
                    Source: {e.source}
                    {e.metadata && 'isMock' in e.metadata && e.metadata.isMock
                      ? ' · mock evidence'
                      : ''}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>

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
          Last verified:{' '}
          {freshness.lastVerifiedAt
            ? new Date(freshness.lastVerifiedAt).toLocaleString()
            : '—'}
          {freshness.nextVerificationAt
            ? ` · Suggested re-check after ${new Date(freshness.nextVerificationAt).toLocaleDateString()}`
            : ''}
          . Verification can become outdated.
        </p>
      ) : null}
    </div>
  )
}
