import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { Button, Card, CardBody, Input, useToast } from '@/components/ui'
import { services } from '@/services'
import { useAuth } from '@/hooks/useAuth'
import { toUserSafeError } from '@/lib/errors'

interface RegisterForm {
  fullName: string
  email: string
  companyName: string
  password: string
}

export function RegisterPage() {
  const navigate = useNavigate()
  const { refreshSession } = useAuth()
  const { push } = useToast()
  const [submitting, setSubmitting] = useState(false)
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<RegisterForm>()

  const onSubmit = handleSubmit(async (values) => {
    setSubmitting(true)
    try {
      await services.auth.register(values)
      await services.audit.record({
        action: 'user.registered',
        entityType: 'user',
        metadata: { email: values.email },
      })
      await refreshSession()
      navigate('/app/dashboard')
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
            Start discovering and qualifying better leads for your business.
          </p>
          <form className="mt-6 space-y-4" onSubmit={onSubmit} noValidate>
            <Input
              label="Full name"
              error={errors.fullName?.message}
              {...register('fullName', { required: 'Full name is required' })}
            />
            <Input
              label="Work email"
              type="email"
              error={errors.email?.message}
              {...register('email', { required: 'Email is required' })}
            />
            <Input
              label="Company / workspace name"
              error={errors.companyName?.message}
              {...register('companyName', { required: 'Company name is required' })}
            />
            <Input
              label="Password"
              type="password"
              error={errors.password?.message}
              {...register('password', {
                required: 'Password is required',
                minLength: { value: 8, message: 'Use at least 8 characters' },
              })}
            />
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
