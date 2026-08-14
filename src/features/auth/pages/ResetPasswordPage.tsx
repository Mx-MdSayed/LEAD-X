import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { Button, Card, CardBody, Input, useToast } from '@/components/ui'
import { services } from '@/services'
import { toUserSafeError } from '@/lib/errors'

interface ResetForm {
  token: string
  password: string
  confirmPassword: string
}

export function ResetPasswordPage() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const { push } = useToast()
  const [submitting, setSubmitting] = useState(false)
  const {
    register,
    handleSubmit,
    watch,
    formState: { errors },
  } = useForm<ResetForm>({
    defaultValues: { token: params.get('token') ?? '' },
  })

  const onSubmit = handleSubmit(async (values) => {
    setSubmitting(true)
    try {
      await services.auth.resetPassword({
        token: values.token,
        password: values.password,
      })
      push({
        title: 'Password updated',
        description: 'You can sign in with your new password.',
        tone: 'success',
      })
      navigate('/login')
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
          <h1 className="text-2xl font-semibold text-ink-900">Choose a new password</h1>
          <p className="mt-1 text-sm text-ink-500">
            Paste the development reset token. Production will use a secure emailed link.
          </p>
          <form className="mt-6 space-y-4" onSubmit={onSubmit} noValidate>
            <Input
              label="Reset token"
              error={errors.token?.message}
              {...register('token', { required: 'Token is required' })}
            />
            <Input
              label="New password"
              type="password"
              error={errors.password?.message}
              {...register('password', {
                required: 'Password is required',
                minLength: { value: 8, message: 'Use at least 8 characters' },
              })}
            />
            <Input
              label="Confirm password"
              type="password"
              error={errors.confirmPassword?.message}
              {...register('confirmPassword', {
                required: 'Confirm your password',
                validate: (value) =>
                  value === watch('password') || 'Passwords do not match',
              })}
            />
            <Button type="submit" className="w-full" loading={submitting}>
              Update password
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
