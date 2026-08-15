import { useEffect, useState } from 'react'
import { PageHeader } from '@/components/common/PageHeader'
import { Badge, Card, CardBody, EmptyState, ErrorState, LoadingState } from '@/components/ui'
import { services } from '@/services'
import type { SecurityEvent } from '@/services/security/securityEventService'
import { useAuth } from '@/hooks/useAuth'
import { rateLimitAdminConfig } from '@/services/security/securityEventService'

/**
 * /admin/security — platform owner security monitoring (Prompt 15).
 * Does not expose raw tokens or secrets.
 */
export function OwnerSecurityPage() {
  const { session } = useAuth()
  const [loading, setLoading] = useState(true)
  const [events, setEvents] = useState<SecurityEvent[]>([])

  useEffect(() => {
    if (!session?.user.isSuperAdmin) {
      setLoading(false)
      return
    }
    setEvents(services.securityEvents.listForOwner(100))
    setLoading(false)
  }, [session?.user.isSuperAdmin])

  if (loading) return <LoadingState />
  if (!session?.user.isSuperAdmin) {
    return <ErrorState title="Access denied" message="Platform owner access required." />
  }

  return (
    <div>
      <PageHeader
        title="Security monitoring"
        description="Authorization failures, rate limits, and webhook security signals. Sensitive payloads are omitted."
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {Object.entries(rateLimitAdminConfig).map(([bucket, cfg]) => (
          <Card key={bucket}>
            <CardBody>
              <p className="text-xs uppercase text-ink-500">{bucket}</p>
              <p className="mt-1 text-sm text-ink-800">
                {cfg.max} / {Math.round(cfg.windowMs / 1000)}s
              </p>
            </CardBody>
          </Card>
        ))}
      </div>

      {events.length === 0 ? (
        <EmptyState
          title="No security events yet"
          description="Events appear when authorization failures or rate limits fire."
        />
      ) : (
        <Card>
          <CardBody className="overflow-x-auto p-0">
            <table className="min-w-full text-left text-sm">
              <thead className="border-b border-ink-100 bg-ink-50 text-xs uppercase text-ink-500">
                <tr>
                  <th className="px-4 py-3">Time</th>
                  <th className="px-4 py-3">Kind</th>
                  <th className="px-4 py-3">Message</th>
                  <th className="px-4 py-3">Tenant</th>
                </tr>
              </thead>
              <tbody>
                {events.map((ev) => (
                  <tr key={ev.id} className="border-b border-ink-50">
                    <td className="px-4 py-3 text-ink-500">
                      {new Date(ev.createdAt).toLocaleString()}
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone="warning">{ev.kind}</Badge>
                    </td>
                    <td className="px-4 py-3 text-ink-800">{ev.message}</td>
                    <td className="px-4 py-3 text-ink-500">{ev.tenantId ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardBody>
        </Card>
      )}
    </div>
  )
}
