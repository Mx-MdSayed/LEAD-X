import { Link } from 'react-router-dom'
import { Check } from 'lucide-react'
import { formatPrice, getActivePlans } from '@/config/plans'
import { Button, Card, CardBody } from '@/components/ui'

export function PricingPage() {
  const plans = getActivePlans()

  return (
    <section className="mx-auto max-w-6xl px-4 py-14">
      <div className="mx-auto max-w-2xl text-center">
        <h1 className="text-3xl font-semibold text-ink-950 sm:text-4xl">Simple, configurable pricing</h1>
        <p className="mt-3 text-ink-600">
          Start with an introductory first month, then choose the plan that matches your campaign
          needs. Plan limits are centralized and admin-configurable — never hard-coded across the
          product.
        </p>
      </div>

      <div className="mt-10 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {plans.map((plan) => (
          <Card key={plan.id} className={plan.id === 'growth' ? 'border-brand-300 ring-1 ring-brand-200' : ''}>
            <CardBody className="flex h-full flex-col">
              <div className="mb-4">
                <h2 className="text-lg font-semibold text-ink-900">{plan.name}</h2>
                <p className="mt-2 font-display text-3xl font-semibold text-ink-950">
                  {formatPrice(plan.monthlyPrice)}
                  <span className="text-sm font-normal text-ink-500">/month</span>
                </p>
                <p className="mt-1 text-sm text-ink-500">
                  {plan.activeCampaignLimit} active campaign
                  {plan.activeCampaignLimit === 1 ? '' : 's'}
                </p>
              </div>
              <ul className="mb-6 space-y-2 text-sm text-ink-600">
                {plan.features.map((feature) => (
                  <li key={feature} className="flex gap-2">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-brand-700" aria-hidden />
                    {feature}
                  </li>
                ))}
              </ul>
              <Link to="/register" className="mt-auto">
                <Button className="w-full" variant={plan.id === 'growth' ? 'primary' : 'outline'}>
                  Choose {plan.name}
                </Button>
              </Link>
            </CardBody>
          </Card>
        ))}
      </div>
    </section>
  )
}
