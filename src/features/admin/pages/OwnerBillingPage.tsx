import { useEffect, useState } from 'react'
import { PageHeader } from '@/components/common/PageHeader'
import { Card, CardBody, LoadingState, useToast } from '@/components/ui'
import { formatPrice } from '@/config/plans'
import { services } from '@/services'
import type { PlatformBillingMetrics } from '@/types'
import { toUserSafeError } from '@/lib/errors'
import { useAuth } from '@/hooks/useAuth'

export function OwnerBillingPage() {
  const { session } = useAuth()
  const { push } = useToast()
  const [loading, setLoading] = useState(true)
  const [metrics, setMetrics] = useState<PlatformBillingMetrics | null>(null)

  useEffect(() => {
    if (!session?.user.isSuperAdmin) {
      setLoading(false)
      return
    }
    void services.billing
      .getPlatformMetrics()
      .then(setMetrics)
      .catch((error) => {
        const safe = toUserSafeError(error)
        push({ title: safe.title, description: safe.message, tone: 'error' })
      })
      .finally(() => setLoading(false))
  }, [session?.user.isSuperAdmin, push])

  if (!session?.user.isSuperAdmin) {
    return (
      <div>
        <PageHeader
          title="Platform billing"
          description="Restricted to platform owners. Tenant customers cannot access MRR or cross-tenant revenue."
        />
      </div>
    )
  }

  if (loading) return <LoadingState />

  return (
    <div>
      <PageHeader
        title="Platform billing"
        description="Aggregated SaaS metrics for platform owners. Customer tenant data remains isolated."
      />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Metric label="Total customers" value={String(metrics?.totalCustomers ?? 0)} />
        <Metric label="Active subscriptions" value={String(metrics?.activeSubscribers ?? 0)} />
        <Metric label="Trial users" value={String(metrics?.trialUsers ?? 0)} />
        <Metric label="Paid users" value={String(metrics?.paidUsers ?? 0)} />
        <Metric label="MRR" value={formatPrice(metrics?.mrr ?? 0)} />
        <Metric label="Estimated ARR" value={formatPrice(metrics?.estimatedArr ?? 0)} />
        <Metric label="Monthly revenue" value={formatPrice(metrics?.monthlyRevenue ?? 0)} />
        <Metric label="Past due" value={String(metrics?.pastDueUsers ?? 0)} />
        <Metric label="New subscriptions" value={String(metrics?.newSubscriptionsThisPeriod ?? 0)} />
        <Metric label="Cancellations" value={String(metrics?.cancellationsThisPeriod ?? 0)} />
        <Metric label="Failed payments" value={String(metrics?.failedPayments ?? 0)} />
        <Metric label="Refunds" value={formatPrice(metrics?.refunds ?? 0)} />
        <Metric
          label="Trial conversion"
          value={
            metrics?.trialConversionRate == null
              ? 'n/a'
              : `${metrics.trialConversionRate}%`
          }
        />
      </div>
      <Card className="mt-4">
        <CardBody className="text-sm text-ink-600">
          MRR is calculated dynamically from active recurring subscriptions only. Estimated ARR =
          MRR × 12. One-time refunds are not counted as MRR. Plan prices come from configuration —
          never hard-coded in this dashboard. See{' '}
          <a className="text-brand-700 hover:underline" href="/admin/revenue">
            Revenue
          </a>{' '}
          for plan breakdown and reconciliation.
        </CardBody>
      </Card>
    </div>
  )
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <Card>
      <CardBody>
        <p className="text-sm text-ink-500">{label}</p>
        <p className="mt-1 font-display text-2xl font-semibold text-ink-950">{value}</p>
      </CardBody>
    </Card>
  )
}
