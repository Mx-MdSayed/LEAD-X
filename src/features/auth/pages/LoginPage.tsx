import { useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { Button, Card, CardBody, Input, useToast } from '@/components/ui'
import { services } from '@/services'
import { useAuth } from '@/hooks/useAuth'
import { toUserSafeError } from '@/lib/errors'

interface LoginForm {
  email: string
  password: string
}

export function LoginPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const { session, refreshSession, onboarding } = useAuth()
  const { push } = useToast()
  const [submitting, setSubmitting] = useState(false)
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginForm>({
    defaultValues: { email: 'demo@leadx.app', password: 'password' },
  })

  if (session) {
    if (onboarding && !onboarding.completed) {
      return <Navigate to="/onboarding" replace />
    }
    const from = (location.state as { from?: string } | null)?.from
    return <Navigate to={from && from.startsWith('/app') ? from : '/app/dashboard'} replace />
  }

  const onSubmit = handleSubmit(async (values) => {
    setSubmitting(true)
    try {
      await services.auth.login(values)
      const next = await refreshSession()
      if (next && !next.onboardingCompleted) {
        navigate('/onboarding')
      } else {
        const from = (location.state as { from?: string } | null)?.from
        navigate(from && from.startsWith('/app') ? from : '/app/dashboard')
      }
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
          <h1 className="text-2xl font-semibold text-ink-900">Welcome back</h1>
          <p className="mt-1 text-sm text-ink-500">
            Demo: <code>demo@leadx.app</code> / <code>password</code>
          </p>
          <form className="mt-6 space-y-4" onSubmit={onSubmit} noValidate>
            <Input
              label="Email"
              type="email"
              autoComplete="email"
              error={errors.email?.message}
              {...register('email', { required: 'Email is required' })}
            />
            <Input
              label="Password"
              type="password"
              autoComplete="current-password"
              error={errors.password?.message}
              {...register('password', { required: 'Password is required' })}
            />
            <div className="flex justify-end">
              <Link to="/forgot-password" className="text-sm text-brand-700 hover:underline">
                Forgot password?
              </Link>
            </div>
            <Button type="submit" className="w-full" loading={submitting}>
              Sign in
            </Button>
          </form>
          <p className="mt-4 text-center text-sm text-ink-500">
            New to LeadX?{' '}
            <Link to="/register" className="font-medium text-brand-700 hover:underline">
              Create an account
            </Link>
          </p>
        </CardBody>
      </Card>
    </section>
  )
}
