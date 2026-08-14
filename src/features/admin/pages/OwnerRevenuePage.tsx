import { useEffect, useState } from 'react'
import { PageHeader } from '@/components/common/PageHeader'
import { Card, CardBody, ErrorState, LoadingState } from '@/components/ui'
import { services } from '@/services'
import type { PlatformBillingMetrics, ReconciliationIssue } from '@/types'
import { formatPrice } from '@/config/plans'
import { useAuth } from '@/hooks/useAuth'

/**
 * /admin/revenue — owner revenue engine (Prompt 14).
 */
export function OwnerRevenuePage() {
  const { session } = useAuth()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [range, setRange] = useState(30)
  const [metrics, setMetrics] = useState<PlatformBillingMetrics | null>(null)
  const [issues, setIssues] = useState<ReconciliationIssue[]>([])

  useEffect(() => {
    if (!session?.user.isSuperAdmin) {
      setLoading(false)
      setError(true)
      return
    }
    void (async () => {
      setLoading(true)
      setError(false)
      try {
        const [m, r] = await Promise.all([
          services.billing.getPlatformMetrics(range),
          services.billing.getReconciliationIssues(),
        ])
        setMetrics(m)
        setIssues(r)
      } catch {
        setError(true)
      } finally {
        setLoading(false)
      }
    })()
  }, [session?.user.isSuperAdmin, range])

  if (loading) return <LoadingState />
  if (error || !metrics || !session?.user.isSuperAdmin) {
    return <ErrorState title="Unable to load revenue" message="Owner access required." />
  }

  return (
    <div>
      <PageHeader
        title="Revenue"
        description="MRR from active recurring subscriptions only. Estimated ARR = MRR × 12. Trial ₹99 revenue is listed separately by plan."
      />

      <div className="mb-4 flex flex-wrap gap-2">
        {[7, 30, 90].map((d) => (
          <button
            key={d}
            type="button"
            className={`rounded-lg border px-3 py-1.5 text-sm ${
              range === d ? 'border-brand-500 bg-brand-50 text-brand-800' : 'border-ink-200'
            }`}
            onClick={() => setRange(d)}
          >
            {d} days
          </button>
        ))}
      </div>

      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Total revenue" value={formatPrice(metrics.totalRevenue)} />
        <Stat label="Current MRR" value={formatPrice(metrics.mrr)} />
        <Stat label="Estimated ARR" value={formatPrice(metrics.estimatedArr)} />
        <Stat label="Monthly revenue" value={formatPrice(metrics.monthlyRevenue)} />
        <Stat label="Active subscribers" value={String(metrics.activeSubscribers)} />
        <Stat label="Trial users" value={String(metrics.trialUsers)} />
        <Stat label="Paid users" value={String(metrics.paidUsers)} />
        <Stat label="Past due" value={String(metrics.pastDueUsers)} />
        <Stat label="Churned / cancelled" value={String(metrics.churnedUsers)} />
        <Stat label="Refunds" value={formatPrice(metrics.refunds)} />
        <Stat
          label="Trial conversion"
          value={
            metrics.trialConversionRate == null
              ? 'Insufficient sample'
              : `${metrics.trialConversionRate}%`
          }
        />
        <Stat
          label="Churn rate"
          value={metrics.churnRate == null ? 'Insufficient sample' : `${metrics.churnRate}%`}
        />
      </div>

      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Stat label="New subs" value={String(metrics.newSubscriptionsThisPeriod)} />
        <Stat label="Upgrades" value={String(metrics.upgradesThisPeriod)} />
        <Stat label="Downgrades" value={String(metrics.downgradesThisPeriod)} />
        <Stat label="Cancellations" value={String(metrics.cancellationsThisPeriod)} />
        <Stat label="Renewals" value={String(metrics.renewalsThisPeriod)} />
        <Stat label="Failed payments" value={String(metrics.failedPayments)} />
      </div>

      <Card className="mb-4">
        <CardBody>
          <h2 className="font-semibold text-ink-900">Revenue by plan</h2>
          <ul className="mt-3 space-y-2 text-sm">
            {metrics.revenueByPlan.map((row) => (
              <li key={row.planId} className="flex items-center justify-between rounded-lg border border-ink-100 px-3 py-2">
                <span>
                  <strong>{row.name}</strong> ({row.code})
                  {row.isTrial ? ' · trial revenue identifiable' : ''}
                </span>
                <span className="text-ink-600">
                  {row.subscribers} subs · {formatPrice(row.revenue)}
                </span>
              </li>
            ))}
          </ul>
        </CardBody>
      </Card>

      <Card>
        <CardBody>
          <h2 className="font-semibold text-ink-900">Payment reconciliation</h2>
          {issues.length === 0 ? (
            <p className="mt-2 text-sm text-ink-500">No reconciliation flags.</p>
          ) : (
            <ul className="mt-3 space-y-2 text-sm">
              {issues.map((i) => (
                <li key={`${i.flag}-${i.entityId}`} className="rounded-lg border border-ink-100 px-3 py-2">
                  <div className="font-medium">{i.flag}</div>
                  <div className="text-ink-600">{i.message}</div>
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>
    </div>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <Card>
      <CardBody>
        <div className="text-xs uppercase tracking-wide text-ink-500">{label}</div>
        <div className="mt-1 text-xl font-semibold text-ink-900">{value}</div>
      </CardBody>
    </Card>
  )
}
