import { Link } from 'react-router-dom'
import { PageHeader } from '@/components/common/PageHeader'
import { Card, CardBody, Input } from '@/components/ui'
import { useAuth } from '@/hooks/useAuth'
import { env } from '@/config/env'
import { useForm } from 'react-hook-form'
import { useState } from 'react'
import { Button, useToast } from '@/components/ui'
import { services } from '@/services'
import { toUserSafeError } from '@/lib/errors'

export function SettingsPage() {
  const { session, can } = useAuth()

  return (
    <div>
      <PageHeader
        title="Settings"
        description="Workspace preferences and account shortcuts."
      />
      <div className="grid max-w-3xl gap-4">
        <Card>
          <CardBody className="space-y-3">
            <h2 className="font-semibold text-ink-900">Account</h2>
            <div className="flex flex-wrap gap-2">
              <Link to="/app/settings/profile">
                <Button variant="outline" size="sm">
                  Profile
                </Button>
              </Link>
              <Link to="/app/settings/security">
                <Button variant="outline" size="sm">
                  Security
                </Button>
              </Link>
              {can('settings.view') ? (
                <Link to="/app/settings/workspace">
                  <Button variant="outline" size="sm">
                    Workspace
                  </Button>
                </Link>
              ) : null}
            </div>
          </CardBody>
        </Card>

        {can('settings.update') ? <WorkspaceNameCard /> : null}

        <Card>
          <CardBody className="space-y-2 text-sm text-ink-600">
            <p>
              <strong className="text-ink-900">Workspace:</strong> {session?.tenant.name}
            </p>
            <p>
              <strong className="text-ink-900">Role:</strong> {session?.membership.role}
            </p>
            <p>
              <strong className="text-ink-900">Environment:</strong> {env.appEnv}
            </p>
            <p>
              <strong className="text-ink-900">Auth provider:</strong> {env.authProvider}
            </p>
          </CardBody>
        </Card>
      </div>
    </div>
  )
}

function WorkspaceNameCard() {
  const { session, refreshSession } = useAuth()
  const { push } = useToast()
  const [submitting, setSubmitting] = useState(false)
  const { register, handleSubmit } = useForm<{ name: string }>({
    defaultValues: { name: session?.tenant.name ?? '' },
  })

  return (
    <Card>
      <CardBody>
        <h2 className="mb-3 font-semibold text-ink-900">Workspace name</h2>
        <form
          className="flex flex-col gap-3 sm:flex-row sm:items-end"
          onSubmit={handleSubmit(async (values) => {
            setSubmitting(true)
            try {
              await services.tenant.updateTenant({ name: values.name })
              await refreshSession()
              push({ title: 'Workspace updated', tone: 'success' })
            } catch (error) {
              const safe = toUserSafeError(error)
              push({ title: safe.title, description: safe.message, tone: 'error' })
            } finally {
              setSubmitting(false)
            }
          })}
        >
          <div className="flex-1">
            <Input label="Name" {...register('name', { required: true })} />
          </div>
          <Button type="submit" loading={submitting}>
            Save
          </Button>
        </form>
      </CardBody>
    </Card>
  )
}
