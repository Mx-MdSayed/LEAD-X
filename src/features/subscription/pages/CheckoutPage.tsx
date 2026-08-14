import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { PageHeader } from '@/components/common/PageHeader'
import { Button, Card, CardBody, useToast } from '@/components/ui'
import { formatPrice, getPlanById, type PlanId } from '@/config/plans'
import { useAuth } from '@/hooks/useAuth'
import { services } from '@/services'
import { toUserSafeError } from '@/lib/errors'

const PLAN_IDS: PlanId[] = ['trial', 'starter', 'growth', 'professional', 'enterprise']

function isPlanId(value: string | undefined): value is PlanId {
  return Boolean(value && PLAN_IDS.includes(value as PlanId))
}

export function CheckoutPage() {
  const { planId } = useParams()
  const [params] = useSearchParams()
  const { can } = useAuth()
  const { push } = useToast()
  const navigate = useNavigate()
  const [step, setStep] = useState(1)
  const [busy, setBusy] = useState(false)
  const [paymentId, setPaymentId] = useState<string | null>(null)

  if (!isPlanId(planId) || planId === 'trial') {
    return (
      <div>
        <PageHeader title="Checkout" description="Invalid plan selection." />
        <Link to="/pricing" className="text-brand-700">
          Back to pricing
        </Link>
      </div>
    )
  }

  const plan = getPlanById(planId)
  const cancelled = params.get('cancelled') === '1'

  if (!can('subscription.manage')) {
    return (
      <div>
        <PageHeader
          title="Checkout"
          description="Only workspace owners can manage billing."
        />
      </div>
    )
  }

  const startPayment = async () => {
    setBusy(true)
    try {
      const session = await services.checkout.startCheckout(planId)
      setPaymentId(session.paymentId)
      setStep(3)
      push({
        title: 'Checkout created',
        description: 'Complete mock payment verification on the next step.',
        tone: 'info',
      })
    } catch (error) {
      const safe = toUserSafeError(error)
      push({ title: safe.title, description: safe.message, tone: 'error' })
    } finally {
      setBusy(false)
    }
  }

  const simulate = async (outcome: 'success' | 'failed' | 'cancelled') => {
    if (!paymentId) return
    setBusy(true)
    try {
      await services.checkout.completeMockCheckout({ paymentId, outcome })
      navigate(`/checkout/${planId}/result?paymentId=${paymentId}`)
    } catch (error) {
      const safe = toUserSafeError(error)
      push({ title: safe.title, description: safe.message, tone: 'error' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      <PageHeader
        title="Checkout"
        description="Payment secrets never leave the server. Subscription activates only after verified payment."
      />
      {cancelled ? (
        <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
          Checkout was cancelled. You can retry below.
        </div>
      ) : null}

      <Card>
        <CardBody className="space-y-4 text-sm">
          <ol className="flex flex-wrap gap-2 text-xs text-ink-500">
            {['Plan', 'Billing info', 'Payment', 'Verification', 'Activation'].map((label, i) => (
              <li
                key={label}
                className={
                  step === i + 1
                    ? 'font-semibold text-brand-800'
                    : step > i + 1
                      ? 'text-ink-800'
                      : ''
                }
              >
                {i + 1}. {label}
              </li>
            ))}
          </ol>

          {step === 1 ? (
            <div className="space-y-3">
              <h2 className="font-semibold text-ink-900">Confirm plan</h2>
              <p className="font-display text-2xl font-semibold">{plan.name}</p>
              <p>
                {formatPrice(plan.monthlyPrice)} / month · Up to{' '}
                {plan.monthlyLeadLimit ?? 'configurable'} leads/month (not guaranteed)
              </p>
              <Button onClick={() => setStep(2)}>Continue</Button>
            </div>
          ) : null}

          {step === 2 ? (
            <div className="space-y-3">
              <h2 className="font-semibold text-ink-900">Billing information</h2>
              <p className="text-ink-600">
                Workspace billing is tied to your authenticated tenant. Card/UPI details are
                collected by the payment provider — LeadX never stores card numbers, CVV, or UPI
                PINs.
              </p>
              <div className="flex gap-2">
                <Button variant="outline" onClick={() => setStep(1)}>
                  Back
                </Button>
                <Button loading={busy} onClick={() => void startPayment()}>
                  Continue to payment
                </Button>
              </div>
            </div>
          ) : null}

          {step === 3 ? (
            <div className="space-y-3">
              <h2 className="font-semibold text-ink-900">Payment (Mock provider)</h2>
              <p className="text-ink-600">
                Development mock simulates gateway outcomes. Production requires a configured
                Razorpay/Cashfree/PayU adapter with server-side secrets.
              </p>
              <p>
                Amount due: <strong>{formatPrice(plan.monthlyPrice)}</strong>
              </p>
              <div className="flex flex-wrap gap-2">
                <Button loading={busy} onClick={() => void simulate('success')}>
                  Simulate success
                </Button>
                <Button loading={busy} variant="outline" onClick={() => void simulate('failed')}>
                  Simulate failure
                </Button>
                <Button
                  loading={busy}
                  variant="outline"
                  onClick={() => void simulate('cancelled')}
                >
                  Simulate cancel
                </Button>
              </div>
            </div>
          ) : null}
        </CardBody>
      </Card>
    </div>
  )
}

export function CheckoutResultPage() {
  const { planId } = useParams()
  const [params] = useSearchParams()
  const paymentId = params.get('paymentId')
  const { push } = useToast()
  const [status, setStatus] = useState<{
    message: string
    subscriptionActive: boolean
    paymentStatus: string
    amount: number
    planName: string
  } | null>(null)

  useEffect(() => {
    if (!paymentId) return
    void services.checkout
      .getCheckoutStatus(paymentId)
      .then((result) => {
        const plan = result.payment.planId
          ? getPlanById(result.payment.planId)
          : isPlanId(planId)
            ? getPlanById(planId)
            : null
        setStatus({
          message: result.message,
          subscriptionActive: result.subscriptionActive,
          paymentStatus: result.payment.status,
          amount: result.payment.amount,
          planName: plan?.name ?? '—',
        })
      })
      .catch((error) => {
        const safe = toUserSafeError(error)
        push({ title: safe.title, description: safe.message, tone: 'error' })
      })
  }, [paymentId, planId, push])

  if (!status) {
    return (
      <div>
        <PageHeader title="Payment status" description="Checking verification…" />
      </div>
    )
  }

  const success = status.paymentStatus === 'success' && status.subscriptionActive

  return (
    <div>
      <PageHeader
        title={success ? 'Payment Successful' : status.message}
        description={
          status.paymentStatus === 'pending'
            ? 'Payment verification is in progress.'
            : success
              ? 'Your subscription is active.'
              : 'You can retry payment or choose another plan.'
        }
      />
      <Card>
        <CardBody className="space-y-2 text-sm">
          <p>
            <strong>Plan:</strong> {status.planName}
          </p>
          <p>
            <strong>Amount:</strong> {formatPrice(status.amount)}
          </p>
          <p>
            <strong>Billing:</strong> Monthly
          </p>
          <p>
            <strong>Subscription:</strong>{' '}
            {status.subscriptionActive ? 'Active' : 'Not active'}
          </p>
          <div className="flex flex-wrap gap-2 pt-3">
            {success ? (
              <Link to="/app/dashboard">
                <Button>Go to Dashboard</Button>
              </Link>
            ) : (
              <>
                <Link to={`/checkout/${planId}`}>
                  <Button>Retry Payment</Button>
                </Link>
                <Link to="/pricing">
                  <Button variant="outline">Choose Another Plan</Button>
                </Link>
                <Link to="/app/billing">
                  <Button variant="outline">Back to Billing</Button>
                </Link>
              </>
            )}
          </div>
        </CardBody>
      </Card>
    </div>
  )
}
