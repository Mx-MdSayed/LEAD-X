import { useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { Button, Card, CardBody, Input, useToast } from '@/components/ui'
import { services } from '@/services'
import { useAuth } from '@/hooks/useAuth'
import { toUserSafeError } from '@/lib/errors'

interface RegisterForm {
  fullName: string
  email: string
  phone: string
  password: string
  confirmPassword: string
  acceptTerms: boolean
}

export function RegisterPage() {
  const navigate = useNavigate()
  const { session, refreshSession, onboarding } = useAuth()
  const { push } = useToast()
  const [submitting, setSubmitting] = useState(false)
  const {
    register,
    handleSubmit,
    watch,
    formState: { errors },
  } = useForm<RegisterForm>({
    defaultValues: { acceptTerms: false },
  })

  if (session) {
    if (onboarding && !onboarding.completed) {
      return <Navigate to="/onboarding" replace />
    }
    return <Navigate to="/app/dashboard" replace />
  }

  const onSubmit = handleSubmit(async (values) => {
    setSubmitting(true)
    try {
      await services.auth.register({
        fullName: values.fullName,
        email: values.email,
        phone: values.phone,
        password: values.password,
        acceptTerms: values.acceptTerms,
      })
      await refreshSession()
      navigate('/onboarding')
    } catch (error) {
      const safe = toUserSafeError(error)
      push({ title: safe.title, description: safe.message, tone: 'error' })
    } finally {
      setSubmitting(false)
    }
  })

  return (
    <section className="mx-auto flex min-h-[70vh] max-w-md items-center px-4 py-12">
      <Card className="w-full">
        <CardBody>
          <h1 className="text-2xl font-semibold text-ink-900">Create your LeadX account</h1>
          <p className="mt-1 text-sm text-ink-500">
            We&apos;ll create your workspace automatically — no manual tenant setup.
          </p>
          <form className="mt-6 space-y-4" onSubmit={onSubmit} noValidate>
            <Input
              label="Full name"
              autoComplete="name"
              error={errors.fullName?.message}
              {...register('fullName', { required: 'Full name is required' })}
            />
            <Input
              label="Work email"
              type="email"
              autoComplete="email"
              error={errors.email?.message}
              {...register('email', { required: 'Email is required' })}
            />
            <Input
              label="Phone"
              type="tel"
              autoComplete="tel"
              error={errors.phone?.message}
              {...register('phone', { required: 'Phone is required' })}
            />
            <Input
              label="Password"
              type="password"
              autoComplete="new-password"
              error={errors.password?.message}
              {...register('password', {
                required: 'Password is required',
                minLength: { value: 8, message: 'Use at least 8 characters' },
              })}
            />
            <Input
              label="Confirm password"
              type="password"
              autoComplete="new-password"
              error={errors.confirmPassword?.message}
              {...register('confirmPassword', {
                required: 'Confirm your password',
                validate: (value) =>
                  value === watch('password') || 'Passwords do not match',
              })}
            />
            <label className="flex items-start gap-2 text-sm text-ink-700">
              <input
                type="checkbox"
                className="mt-1"
                {...register('acceptTerms', {
                  required: 'You must accept the terms',
                })}
              />
              <span>
                I accept the LeadX terms of service and privacy policy.
                {errors.acceptTerms ? (
                  <span className="mt-1 block text-danger-500" role="alert">
                    {errors.acceptTerms.message}
                  </span>
                ) : null}
              </span>
            </label>
            <Button type="submit" className="w-full" loading={submitting}>
              Create account
            </Button>
          </form>
          <p className="mt-4 text-center text-sm text-ink-500">
            Already have an account?{' '}
            <Link to="/login" className="font-medium text-brand-700 hover:underline">
              Sign in
            </Link>
          </p>
        </CardBody>
      </Card>
    </section>
  )
}
