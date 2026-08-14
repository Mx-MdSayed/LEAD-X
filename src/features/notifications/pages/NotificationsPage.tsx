import { PageHeader } from '@/components/common/PageHeader'
import { Badge, Button, Card, CardBody, EmptyState } from '@/components/ui'
import { useAuth } from '@/hooks/useAuth'
import { seedData } from '@/data/seed'
import { services } from '@/services'
import { useState } from 'react'

export function NotificationsPage() {
  const { session } = useAuth()
  const [version, setVersion] = useState(0)
  const notifications = seedData.notifications.filter((n) => n.userId === session?.user.id)
  void version

  return (
    <div>
      <PageHeader
        title="Notifications"
        description="Campaign, credit, subscription, and system alerts."
        actions={
          <Button
            variant="outline"
            onClick={async () => {
              if (!session) return
              await services.notifications.markAllRead(session.user.id)
              setVersion((v) => v + 1)
            }}
          >
            Mark all read
          </Button>
        }
      />
      {notifications.length === 0 ? (
        <EmptyState title="You're all caught up" description="New lead and billing alerts will appear here." />
      ) : (
        <div className="space-y-3">
          {notifications.map((n) => (
            <Card key={n.id}>
              <CardBody className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-semibold text-ink-900">{n.title}</p>
                  <p className="mt-1 text-sm text-ink-600">{n.body}</p>
                </div>
                <Badge tone={n.readAt ? 'neutral' : 'brand'}>{n.readAt ? 'read' : 'new'}</Badge>
              </CardBody>
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}
