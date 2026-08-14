import { useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { Button, Card, CardBody, Input, Textarea, useToast } from '@/components/ui'
import { useAuth } from '@/hooks/useAuth'
import { services } from '@/services'
import { toUserSafeError } from '@/lib/errors'
import { APP_NAME } from '@/config/app'
import { cn } from '@/lib/cn'

const LEAD_INTERESTS = [
  'Buyers',
  'Distributors',
  'Dealers',
  'Retailers',
  'Investors',
  'Service Clients',
  'Business Clients',
  'Other',
] as const

interface BusinessForm {
  name: string
  businessType: string
  industry: string
  country: string
  website?: string
  phone?: string
  email?: string
  description?: string
  city?: string
  state?: string
}

export function OnboardingPage() {
  const navigate = useNavigate()
  const { session, onboarding, createBusiness, refreshSession, loading } = useAuth()
  const { push } = useToast()
  const [step, setStep] = useState<1 | 2 | 3>(1)
  const [leadInterest, setLeadInterest] = useState<string>('Buyers')
  const [submitting, setSubmitting] = useState(false)

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<BusinessForm>({
    defaultValues: { country: 'India' },
  })

  if (loading) return null
  if (!session) return <Navigate to="/login" replace />
  if (onboarding?.completed) return <Navigate to="/app/dashboard" replace />

  const finish = async () => {
    setSubmitting(true)
    try {
      await services.tenant.completeOnboarding({ leadInterest })
      await refreshSession()
      navigate('/app/dashboard')
    } catch (error) {
      const safe = toUserSafeError(error)
      push({ title: safe.title, description: safe.message, tone: 'error' })
    } finally {
      setSubmitting(false)
    }
  }

  const onCreateBusiness = handleSubmit(async (values) => {
    setSubmitting(true)
    try {
      await createBusiness({
        name: values.name,
        businessType: values.businessType,
        industry: values.industry,
        country: values.country,
        website: values.website,
        phone: values.phone,
        email: values.email,
        description: values.description,
        city: values.city,
        state: values.state,
      })
      await services.tenant.updateOnboardingStep('lead_interest')
      setStep(3)
    } catch (error) {
      const safe = toUserSafeError(error)
      push({ title: safe.title, description: safe.message, tone: 'error' })
    } finally {
      setSubmitting(false)
    }
  })

  return (
    <div className="min-h-screen bg-[radial-gradient(ellipse_at_top,_#ecfdf8_0%,_#f8fafc_50%,_#f1f5f9_100%)] px-4 py-10">
      <div className="mx-auto max-w-2xl">
        <div className="mb-6 text-center">
          <p className="font-display text-2xl font-semibold text-ink-950">{APP_NAME}</p>
          <p className="mt-1 text-sm text-ink-500">Step {step} of 3</p>
          <div className="mx-auto mt-4 flex max-w-xs gap-2">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className={cn(
                  'h-1.5 flex-1 rounded-full',
                  n <= step ? 'bg-brand-600' : 'bg-ink-200',
                )}
              />
            ))}
          </div>
        </div>

        <Card>
          <CardBody>
            {step === 1 ? (
              <div className="space-y-4 text-center sm:text-left">
                <h1 className="text-2xl font-semibold text-ink-900">Welcome to LeadX</h1>
                <p className="text-ink-600">
                  Find better leads and grow faster. Next, we&apos;ll set up your first business
                  profile so campaigns and leads stay organized.
                </p>
                <p className="rounded-lg bg-ink-50 px-3 py-2 text-sm text-ink-600">
                  Workspace created: <strong>{session.tenant.name}</strong>
                </p>
                <Button
                  onClick={() => {
                    void services.tenant.updateOnboardingStep('business')
                    setStep(2)
                  }}
                >
                  Continue
                </Button>
              </div>
            ) : null}

            {step === 2 ? (
              <form className="space-y-4" onSubmit={onCreateBusiness} noValidate>
                <div>
                  <h1 className="text-2xl font-semibold text-ink-900">Create your first business</h1>
                  <p className="mt-1 text-sm text-ink-500">
                    Required fields help targeting later. You can add more businesses anytime.
                  </p>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Input
                    label="Business name *"
                    error={errors.name?.message}
                    {...register('name', { required: 'Business name is required' })}
                  />
                  <Input
                    label="Business type *"
                    error={errors.businessType?.message}
                    {...register('businessType', { required: 'Business type is required' })}
                  />
                  <Input
                    label="Industry *"
                    error={errors.industry?.message}
                    {...register('industry', { required: 'Industry is required' })}
                  />
                  <Input
                    label="Country *"
                    error={errors.country?.message}
                    {...register('country', { required: 'Country is required' })}
                  />
                  <Input label="Website" {...register('website')} />
                  <Input label="Phone" {...register('phone')} />
                  <Input label="Email" type="email" {...register('email')} />
                  <Input label="City" {...register('city')} />
                  <Input label="State" {...register('state')} />
                </div>
                <Textarea label="Description" {...register('description')} />
                <div className="flex gap-2">
                  <Button type="button" variant="outline" onClick={() => setStep(1)}>
                    Back
                  </Button>
                  <Button type="submit" loading={submitting}>
                    Save business
                  </Button>
                </div>
              </form>
            ) : null}

            {step === 3 ? (
              <div className="space-y-4">
                <div>
                  <h1 className="text-2xl font-semibold text-ink-900">
                    What type of leads are you interested in?
                  </h1>
                  <p className="mt-1 text-sm text-ink-500">
                    This helps shape your first campaign later. You can change it anytime.
                  </p>
                </div>
                <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Lead interest">
                  {LEAD_INTERESTS.map((interest) => (
                    <button
                      key={interest}
                      type="button"
                      role="radio"
                      aria-checked={leadInterest === interest}
                      className={cn(
                        'rounded-xl border px-4 py-3 text-left text-sm font-medium transition',
                        leadInterest === interest
                          ? 'border-brand-500 bg-brand-50 text-brand-900'
                          : 'border-ink-200 bg-white text-ink-700 hover:bg-ink-50',
                      )}
                      onClick={() => setLeadInterest(interest)}
                    >
                      {interest}
                    </button>
                  ))}
                </div>
                <div className="flex gap-2">
                  <Button type="button" variant="outline" onClick={() => setStep(2)}>
                    Back
                  </Button>
                  <Button loading={submitting} onClick={() => void finish()}>
                    Go to dashboard
                  </Button>
                </div>
              </div>
            ) : null}
          </CardBody>
        </Card>
      </div>
    </div>
  )
}
