import { PageHeader } from '@/components/common/PageHeader'
import { Badge, Button, Card, CardBody } from '@/components/ui'
import { formatPrice, getActivePlans, getPlanById } from '@/config/plans'
import { useAuth } from '@/hooks/useAuth'
import { seedData } from '@/data/seed'

export function SubscriptionPage() {
  const { session } = useAuth()
  const subscription = seedData.subscriptions.find((s) => s.tenantId === session?.tenant.id)
  const plan = subscription ? getPlanById(subscription.planId) : null
  const credits = seedData.creditAccounts.find((c) => c.tenantId === session?.tenant.id)
  const plans = getActivePlans()

  return (
    <div>
      <PageHeader
        title="Subscription"
        description="Plans and credit limits are centralized — payment gateway integration comes later."
      />
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-1">
          <CardBody className="space-y-3 text-sm">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold text-ink-900">Current plan</h2>
              <Badge tone="success">{subscription?.status ?? 'none'}</Badge>
            </div>
            <p className="font-display text-2xl font-semibold text-ink-950">
              {plan?.name ?? 'No plan'}
            </p>
            {plan ? (
              <p className="text-ink-600">
                {formatPrice(plan.monthlyPrice)}/month · {plan.activeCampaignLimit} active campaigns
              </p>
            ) : null}
            <p className="text-ink-500">
              Credits remaining:{' '}
              <strong className="text-ink-800">
                {credits?.remainingCredits ?? 'Configurable'}
              </strong>
            </p>
            <Button disabled>Manage billing (soon)</Button>
          </CardBody>
        </Card>
        <Card className="lg:col-span-2">
          <CardBody>
            <h2 className="mb-4 font-semibold text-ink-900">Available plans</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {plans.map((p) => (
                <div key={p.id} className="rounded-xl border border-ink-200 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-semibold text-ink-900">{p.name}</p>
                    {p.id === plan?.id ? <Badge tone="brand">Current</Badge> : null}
                  </div>
                  <p className="mt-1 text-lg font-semibold">{formatPrice(p.monthlyPrice)}</p>
                  <p className="mt-1 text-sm text-ink-500">
                    {p.activeCampaignLimit} campaign limit
                  </p>
                </div>
              ))}
            </div>
          </CardBody>
        </Card>
      </div>
    </div>
  )
}
