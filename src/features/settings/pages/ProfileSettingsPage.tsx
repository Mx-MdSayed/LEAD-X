import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { PageHeader } from '@/components/common/PageHeader'
import { Button, Card, CardBody, Input, useToast } from '@/components/ui'
import { useAuth } from '@/hooks/useAuth'
import { services } from '@/services'
import { toUserSafeError } from '@/lib/errors'

interface ProfileForm {
  fullName: string
  phone: string
  timezone: string
  avatarUrl: string
}

export function ProfileSettingsPage() {
  const { session, refreshSession, can } = useAuth()
  const { push } = useToast()
  const [submitting, setSubmitting] = useState(false)
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<ProfileForm>({
    defaultValues: {
      fullName: session?.user.fullName ?? '',
      phone: session?.user.phone ?? '',
      timezone: session?.user.timezone ?? 'Asia/Kolkata',
      avatarUrl: session?.user.avatarUrl ?? '',
    },
  })

  const onSubmit = handleSubmit(async (values) => {
    if (!can('settings.update') && !can('settings.view')) return
    setSubmitting(true)
    try {
      await services.auth.updateProfile({
        fullName: values.fullName,
        phone: values.phone || null,
        timezone: values.timezone,
        avatarUrl: values.avatarUrl || null,
      })
      await refreshSession()
      push({ title: 'Profile updated', tone: 'success' })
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
        title="Profile"
        description="Email is your authentication identity. Changing email requires a secure auth flow later."
      />
      <Card className="max-w-xl">
        <CardBody>
          <form className="space-y-4" onSubmit={onSubmit} noValidate>
            <Input
              label="Full name"
              error={errors.fullName?.message}
              {...register('fullName', { required: 'Name is required' })}
            />
            <Input label="Email" value={session?.user.email ?? ''} readOnly disabled />
            <Input label="Phone" {...register('phone')} />
            <Input label="Timezone" {...register('timezone')} />
            <Input
              label="Avatar URL"
              hint="Optional image URL"
              {...register('avatarUrl')}
            />
            <Button type="submit" loading={submitting}>
              Save profile
            </Button>
          </form>
        </CardBody>
      </Card>
    </div>
  )
}
