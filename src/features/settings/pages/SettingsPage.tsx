import { PageHeader } from '@/components/common/PageHeader'
import { Card, CardBody, Input } from '@/components/ui'
import { useAuth } from '@/hooks/useAuth'
import { env } from '@/config/env'

export function SettingsPage() {
  const { session } = useAuth()

  return (
    <div>
      <PageHeader
        title="Settings"
        description="Profile and workspace preferences. Secrets never live in the frontend."
      />
      <div className="grid max-w-3xl gap-4">
        <Card>
          <CardBody className="space-y-4">
            <Input label="Full name" defaultValue={session?.user.fullName} readOnly />
            <Input label="Email" defaultValue={session?.user.email} readOnly />
            <Input label="Workspace" defaultValue={session?.tenant.name} readOnly />
          </CardBody>
        </Card>
        <Card>
          <CardBody className="space-y-2 text-sm text-ink-600">
            <p>
              <strong className="text-ink-900">Environment:</strong> {env.appEnv}
            </p>
            <p>
              <strong className="text-ink-900">AI provider:</strong> {env.aiProvider}
            </p>
            <p>
              <strong className="text-ink-900">Lead provider:</strong> {env.leadProvider}
            </p>
            <p>
              <strong className="text-ink-900">Payment provider:</strong> {env.paymentProvider}
            </p>
          </CardBody>
        </Card>
      </div>
    </div>
  )
}
