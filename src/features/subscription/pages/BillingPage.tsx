import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { PageHeader } from '@/components/common/PageHeader'
import {
  Badge,
  Button,
  Card,
  CardBody,
  EmptyState,
  LoadingState,
  useToast,
} from '@/components/ui'
import { formatPrice, getActivePlans, getPlanById } from '@/config/plans'
import { useAuth } from '@/hooks/useAuth'
import { services } from '@/services'
import type {
  CreditTransaction,
  Invoice,
  Payment,
  Subscription,
  TenantAiUsageSummary,
} from '@/types'
import { toUserSafeError } from '@/lib/errors'
import { cn } from '@/lib/cn'

export function BillingPage() {
  const { can } = useAuth()
  const { push } = useToast()
  const navigate = useNavigate()
  const [loading, setLoading] = useState(true)
  const [sub, setSub] = useState<Subscription | null>(null)
  const [payments, setPayments] = useState<Payment[]>([])
  const [invoices, setInvoices] = useState<Invoice[]>([])
  const [ledger, setLedger] = useState<CreditTransaction[]>([])
  const [balance, setBalance] = useState<{ balance: number; reserved: number; available: number } | null>(
    null,
  )
  const [usage, setUsage] = useState<Awaited<
    ReturnType<typeof services.planLimits.getUsageSnapshot>
  >>(null)
  const [aiUsage, setAiUsage] = useState<TenantAiUsageSummary | null>(null)
  const [busy, setBusy] = useState(false)

  const load = async () => {
    setLoading(true)
    try {
      const [s, p, i, l, b, u, ai] = await Promise.all([
        services.billing.getCurrentSubscription(),
        services.billing.listPayments(),
        services.billing.listInvoices(),
        services.creditService.getLedger(),
        services.creditService.getBalance(),
        services.planLimits.getUsageSnapshot(),
        services.aiUsage.getTenantUsage().catch(() => null),
      ])
      setSub(s)
      setPayments(p)
      setInvoices(i)
      setLedger(l)
      setBalance(b)
      setUsage(u)
      setAiUsage(ai)
    } catch (error) {
      const safe = toUserSafeError(error)
      push({ title: safe.title, description: safe.message, tone: 'error' })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (!can('subscription.view')) {
      setLoading(false)
      return
    }
    void load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [can])

  if (!can('subscription.view')) {
    return (
      <EmptyState
        title="Access denied"
        description="You do not have permission to view billing."
      />
    )
  }

  if (loading) return <LoadingState />

  const plan = sub ? getPlanById(sub.planId) : null
  const plans = getActivePlans().filter((p) => p.id !== 'trial')

  return (
    <div>
      <PageHeader
        title="Billing"
        description="AI-powered lead discovery, verification and qualification. Lead quality depends on available data sources, targeting accuracy and verification coverage — never guaranteed conversion."
        actions={
          <div className="flex flex-wrap gap-2">
            <Link to="/app/billing/usage">
              <Button size="sm" variant="outline">
                Usage
              </Button>
            </Link>
            {can('subscription.manage') ? (
              <Link to="/pricing">
                <Button size="sm">Compare plans</Button>
              </Link>
            ) : null}
          </div>
        }
      />

      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardBody className="space-y-2 text-sm">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold text-ink-900">Current plan</h2>
              <Badge tone="success">{sub?.status ?? 'none'}</Badge>
            </div>
            <p className="font-display text-2xl font-semibold">{plan?.name ?? '—'}</p>
            {plan ? (
              <p className="text-ink-600">
                {formatPrice(plan.monthlyPrice)}/{plan.billingInterval}
              </p>
            ) : null}
            <p className="text-ink-500">
              Period ends{' '}
              {sub ? new Date(sub.currentPeriodEnd).toLocaleDateString() : '—'}
            </p>
            {sub?.cancelAtPeriodEnd ? (
              <p className="text-amber-800">Cancels at period end</p>
            ) : null}
            {can('subscription.manage') ? (
              <div className="flex flex-wrap gap-2 pt-2">
                <Button
                  size="sm"
                  variant="outline"
                  loading={busy}
                  onClick={() => {
                    setBusy(true)
                    void services.billing
                      .cancel()
                      .then(() => {
                        push({ title: 'Cancellation scheduled at period end', tone: 'success' })
                        return load()
                      })
                      .catch((error) => {
                        const safe = toUserSafeError(error)
                        push({ title: safe.title, description: safe.message, tone: 'error' })
                      })
                      .finally(() => setBusy(false))
                  }}
                >
                  Cancel at period end
                </Button>
              </div>
            ) : null}
          </CardBody>
        </Card>

        <Card>
          <CardBody className="space-y-2 text-sm">
            <h2 className="font-semibold text-ink-900">Credits</h2>
            <p className="font-display text-2xl font-semibold">
              {balance?.available ?? 0} remaining
            </p>
            <p className="text-ink-500">
              Balance {balance?.balance ?? 0} · Reserved {balance?.reserved ?? 0}
            </p>
            <p className="text-xs text-ink-400">
              Credits are only used for billable operations (discovery, verification, AI
              qualification, export) — never for viewing or filtering leads.
            </p>
          </CardBody>
        </Card>

        <Card>
          <CardBody className="space-y-2 text-sm">
            <h2 className="font-semibold text-ink-900">Billing period</h2>
            <p>
              {sub
                ? `${new Date(sub.currentPeriodStart).toLocaleDateString()} – ${new Date(sub.currentPeriodEnd).toLocaleDateString()}`
                : '—'}
            </p>
            <p className="text-ink-500">Provider: {sub?.provider ?? '—'}</p>
          </CardBody>
        </Card>
      </div>

      {usage ? (
        <Card className="mt-4">
          <CardBody>
            <h2 className="mb-4 font-semibold text-ink-900">Plan usage</h2>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {usage.cards.map((card) => (
                <UsageCard key={card.feature} {...card} />
              ))}
            </div>
          </CardBody>
        </Card>
      ) : null}

      {aiUsage ? (
        <Card className="mt-4">
          <CardBody className="text-sm">
            <h2 className="mb-2 font-semibold text-ink-900">AI Qualifications</h2>
            <p className="font-display text-xl font-semibold text-ink-950">
              {aiUsage.unlimited
                ? 'Unlimited'
                : `${aiUsage.qualificationsUsed} / ${aiUsage.qualificationsLimit ?? '—'}`}
            </p>
            <p className="mt-1 text-ink-500">
              AI credits used this period: {aiUsage.aiCreditsUsed}
              {aiUsage.aiCreditsRemaining != null
                ? ` · Remaining slot: ${aiUsage.aiCreditsRemaining}`
                : ''}
            </p>
            <p className="mt-1 text-xs text-ink-400">
              Period {new Date(aiUsage.periodStart).toLocaleDateString()} –{' '}
              {new Date(aiUsage.periodEnd).toLocaleDateString()}
            </p>
          </CardBody>
        </Card>
      ) : null}

      {can('subscription.manage') ? (
        <Card className="mt-4">
          <CardBody>
            <h2 className="mb-3 font-semibold text-ink-900">Upgrade / Downgrade</h2>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {plans.map((p) => (
                <div key={p.id} className="rounded-xl border border-ink-200 p-4 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-semibold">{p.name}</p>
                    {p.id === plan?.id ? <Badge tone="brand">Current</Badge> : null}
                  </div>
                  <p className="mt-1 text-lg font-semibold">{formatPrice(p.monthlyPrice)}</p>
                  <p className="text-xs text-ink-500">
                    Up to {p.monthlyLeadLimit ?? 'configurable'} leads/month
                  </p>
                  {p.id !== plan?.id && can('subscription.manage') ? (
                    <Button
                      className="mt-3 w-full"
                      size="sm"
                      variant="outline"
                      onClick={() => navigate(`/checkout/${p.id}`)}
                    >
                      Choose {p.name}
                    </Button>
                  ) : null}
                </div>
              ))}
            </div>
          </CardBody>
        </Card>
      ) : null}

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card>
          <CardBody>
            <h2 className="mb-3 font-semibold text-ink-900">Payment history</h2>
            {payments.length === 0 ? (
              <p className="text-sm text-ink-500">No payments yet.</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {payments.map((p) => (
                  <li key={p.id} className="flex justify-between border-b border-ink-50 pb-2">
                    <span>
                      {formatPrice(p.amount)} · {p.planId ?? '—'}
                    </span>
                    <Badge
                      tone={
                        p.status === 'success'
                          ? 'success'
                          : p.status === 'failed'
                            ? 'danger'
                            : 'neutral'
                      }
                    >
                      {p.status}
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <h2 className="mb-3 font-semibold text-ink-900">Invoices</h2>
            {invoices.length === 0 ? (
              <p className="text-sm text-ink-500">No invoices yet.</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {invoices.map((inv) => (
                  <li key={inv.id} className="flex justify-between border-b border-ink-50 pb-2">
                    <span>
                      {inv.invoiceNumber} · {formatPrice(inv.amount)}
                    </span>
                    <span className="text-ink-500">{inv.status}</span>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-3 text-xs text-ink-400">
              Invoice download will use server-generated documents — no fake PDFs.
            </p>
          </CardBody>
        </Card>
      </div>

      <Card className="mt-4">
        <CardBody>
          <h2 className="mb-3 font-semibold text-ink-900">Credit ledger</h2>
          {ledger.length === 0 ? (
            <p className="text-sm text-ink-500">No credit transactions yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full text-left text-sm">
                <thead className="text-ink-500">
                  <tr>
                    <th className="py-2 pr-4">Date</th>
                    <th className="py-2 pr-4">Operation</th>
                    <th className="py-2 pr-4">Credits</th>
                    <th className="py-2">Balance</th>
                  </tr>
                </thead>
                <tbody>
                  {ledger.slice(0, 20).map((tx) => (
                    <tr key={tx.id} className="border-t border-ink-50">
                      <td className="py-2 pr-4">
                        {new Date(tx.createdAt).toLocaleDateString()}
                      </td>
                      <td className="py-2 pr-4">{tx.description}</td>
                      <td className="py-2 pr-4">{tx.amount}</td>
                      <td className="py-2">{tx.balanceAfter ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardBody>
      </Card>
    </div>
  )
}

function UsageCard({
  label,
  used,
  limit,
  unlimited,
}: {
  feature: string
  label: string
  used: number
  limit: number | null
  unlimited: boolean
}) {
  const pct =
    unlimited || limit == null || limit <= 0 ? 0 : Math.min(100, Math.round((used / limit) * 100))
  return (
    <div className="rounded-lg border border-ink-100 p-3">
      <div className="flex items-center justify-between text-sm">
        <span className="capitalize text-ink-700">{label}</span>
        <span className="font-medium">
          {unlimited ? 'Unlimited' : `${used} / ${limit ?? '—'}`}
        </span>
      </div>
      {!unlimited ? (
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-ink-100">
          <div
            className={cn('h-full rounded-full bg-brand-600', pct > 90 && 'bg-amber-600')}
            style={{ width: `${pct}%` }}
          />
        </div>
      ) : (
        <p className="mt-2 text-xs text-ink-400">No numeric cap on this plan</p>
      )}
    </div>
  )
}

/** Alias — /app/subscription redirects conceptually to billing */
export { BillingPage as SubscriptionPage }
