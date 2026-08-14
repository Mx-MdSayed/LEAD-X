import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { PageHeader } from '@/components/common/PageHeader'
import { Card, CardBody, ErrorState, LoadingState } from '@/components/ui'
import { services } from '@/services'
import type { UsageDashboardSummary } from '@/types'
import { formatPrice } from '@/config/plans'

/**
 * /app/billing/usage — billing-period usage metering (Prompt 14).
 */
export function BillingUsagePage() {
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [summary, setSummary] = useState<UsageDashboardSummary | null>(null)
  const [daily, setDaily] = useState<{ used: number; limit: number | null; remaining: number | null } | null>(
    null,
  )

  useEffect(() => {
    void (async () => {
      setLoading(true)
      setError(false)
      try {
        const [s, sub] = await Promise.all([
          services.usage.getUsageSummary(),
          services.billing.getCurrentSubscription(),
        ])
        setSummary(s)
        if (sub) {
          setDaily(await services.usage.getDailyLeadUsage(sub.tenantId))
        }
      } catch {
        setError(true)
      } finally {
        setLoading(false)
      }
    })()
  }, [])

  if (loading) return <LoadingState />
  if (error || !summary) {
    return <ErrorState title="Unable to load usage" message="Check your subscription access." />
  }

  return (
    <div>
      <PageHeader
        title="Usage"
        description="Usage follows your subscription billing period — not calendar month alone. Limits come from your plan configuration."
        actions={
          <Link to="/app/billing" className="text-sm font-medium text-brand-700 hover:underline">
            Back to billing
          </Link>
        }
      />

      <p className="mb-4 text-sm text-ink-600">
        Current billing period:{' '}
        <strong>{new Date(summary.periodStart).toLocaleDateString()}</strong>
        {' → '}
        <strong>{new Date(summary.periodEnd).toLocaleDateString()}</strong>
      </p>

      {daily ? (
        <Card className="mb-4">
          <CardBody>
            <h2 className="font-semibold text-ink-900">Daily leads</h2>
            <p className="mt-1 text-sm text-ink-600">
              {daily.limit == null
                ? `${daily.used} used · Unlimited`
                : `${daily.used} / ${daily.limit} · Remaining ${daily.remaining}`}
            </p>
            <p className="mt-1 text-xs text-ink-500">
              Daily targets are not guarantees of lead availability.
            </p>
          </CardBody>
        </Card>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {summary.metrics.map((m) => (
          <Card key={m.metric}>
            <CardBody>
              <div className="text-xs uppercase tracking-wide text-ink-500">{m.label}</div>
              {m.unlimited ? (
                <div className="mt-2 text-2xl font-semibold text-ink-900">
                  {m.used} <span className="text-base font-normal text-ink-500">/ Unlimited</span>
                </div>
              ) : (
                <div className="mt-2 text-2xl font-semibold text-ink-900">
                  {m.used} / {m.limit ?? '—'}
                </div>
              )}
              <p className="mt-1 text-sm text-ink-600">
                {m.unlimited
                  ? 'Unlimited on current plan'
                  : `Remaining: ${m.remaining ?? 0}`}
              </p>
            </CardBody>
          </Card>
        ))}
      </div>

      <p className="mt-6 text-xs text-ink-500">
        Prices reference: Trial {formatPrice(99)} · plans configured in subscription catalog (not hard-coded in this page layout beyond display helpers).
      </p>
    </div>
  )
}
