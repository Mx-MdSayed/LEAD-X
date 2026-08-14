import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { PageHeader } from '@/components/common/PageHeader'
import { Button, Card, CardBody, Input, useToast } from '@/components/ui'
import { useAuth } from '@/hooks/useAuth'
import { services } from '@/services'
import { toUserSafeError } from '@/lib/errors'

interface PasswordForm {
  currentPassword: string
  newPassword: string
  confirmPassword: string
}

export function SecuritySettingsPage() {
  const { session, logout } = useAuth()
  const { push } = useToast()
  const [submitting, setSubmitting] = useState(false)
  const {
    register,
    handleSubmit,
    watch,
    reset,
    formState: { errors },
  } = useForm<PasswordForm>()

  const onSubmit = handleSubmit(async (values) => {
    setSubmitting(true)
    try {
      await services.auth.changePassword({
        currentPassword: values.currentPassword,
        newPassword: values.newPassword,
      })
      reset()
      push({ title: 'Password updated', tone: 'success' })
    } catch (error) {
      const safe = toUserSafeError(error)
      push({ title: safe.title, description: safe.message, tone: 'error' })
    } finally {
      setSubmitting(false)
    }
  })

  return (
    <div>
      <PageHeader
        title="Security"
        description="Password and session controls. Production will use the authentication provider’s secure flows."
      />
      <div className="grid max-w-xl gap-4">
        <Card>
          <CardBody>
            <h2 className="mb-3 font-semibold text-ink-900">Change password</h2>
            <form className="space-y-4" onSubmit={onSubmit} noValidate>
              <Input
                label="Current password"
                type="password"
                error={errors.currentPassword?.message}
                {...register('currentPassword', { required: 'Required' })}
              />
              <Input
                label="New password"
                type="password"
                error={errors.newPassword?.message}
                {...register('newPassword', {
                  required: 'Required',
                  minLength: { value: 8, message: 'Use at least 8 characters' },
                })}
              />
              <Input
                label="Confirm new password"
                type="password"
                error={errors.confirmPassword?.message}
                {...register('confirmPassword', {
                  required: 'Confirm password',
                  validate: (value) =>
                    value === watch('newPassword') || 'Passwords do not match',
                })}
              />
              <Button type="submit" loading={submitting}>
                Update password
              </Button>
            </form>
          </CardBody>
        </Card>

        <Card>
          <CardBody className="space-y-3 text-sm">
            <h2 className="font-semibold text-ink-900">Session</h2>
            <p className="text-ink-600">
              Account status: <strong>{session?.user.status}</strong>
            </p>
            <p className="text-ink-600">
              Last login:{' '}
              {session?.user.lastLoginAt
                ? new Date(session.user.lastLoginAt).toLocaleString()
                : '—'}
            </p>
            <Button variant="outline" onClick={() => void logout()}>
              Sign out this device
            </Button>
            <Button variant="ghost" disabled>
              Sign out other sessions (soon)
            </Button>
            <Button variant="ghost" disabled>
              Request account deletion (soon)
            </Button>
          </CardBody>
        </Card>
      </div>
    </div>
  )
}
