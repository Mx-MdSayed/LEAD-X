import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { Button, Card, CardBody, Input, useToast } from '@/components/ui'
import { services } from '@/services'

interface ForgotForm {
  email: string
}

export function ForgotPasswordPage() {
  const { push } = useToast()
  const [submitting, setSubmitting] = useState(false)
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<ForgotForm>()

  const onSubmit = handleSubmit(async (values) => {
    setSubmitting(true)
    try {
      await services.auth.requestPasswordReset(values.email)
      push({
        title: 'Check your email',
        description: 'If an account exists, reset instructions were sent.',
        tone: 'success',
      })
    } finally {
      setSubmitting(false)
    }
  })

  return (
    <section className="mx-auto flex min-h-[70vh] max-w-md items-center px-4 py-12">
      <Card className="w-full">
        <CardBody>
          <h1 className="text-2xl font-semibold text-ink-900">Reset password</h1>
          <p className="mt-1 text-sm text-ink-500">
            Enter your email and we’ll send reset instructions when available.
          </p>
          <form className="mt-6 space-y-4" onSubmit={onSubmit} noValidate>
            <Input
              label="Email"
              type="email"
              error={errors.email?.message}
              {...register('email', { required: 'Email is required' })}
            />
            <Button type="submit" className="w-full" loading={submitting}>
              Send reset link
            </Button>
          </form>
          <p className="mt-4 text-center text-sm text-ink-500">
            <Link to="/login" className="font-medium text-brand-700 hover:underline">
              Back to login
            </Link>
          </p>
        </CardBody>
      </Card>
    </section>
  )
}
