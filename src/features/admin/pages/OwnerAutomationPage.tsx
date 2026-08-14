import { useEffect, useState } from 'react'
import { PageHeader } from '@/components/common/PageHeader'
import { Card, CardBody, ErrorState, LoadingState } from '@/components/ui'
import { services } from '@/services'
import type { OwnerAutomationOverview } from '@/types'
import { useAuth } from '@/hooks/useAuth'

/**
 * /admin/automation — owner automation monitoring (Prompt 13).
 * No customer-private lead payloads across tenants.
 */
export function OwnerAutomationPage() {
  const { session } = useAuth()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [overview, setOverview] = useState<OwnerAutomationOverview | null>(null)

  useEffect(() => {
    if (!session?.user.isSuperAdmin) {
      setLoading(false)
      setError(true)
      return
    }
    void (async () => {
      setLoading(true)
      setError(false)
      try {
        setOverview(await services.automation.getOwnerOverview())
      } catch {
        setError(true)
      } finally {
        setLoading(false)
      }
    })()
  }, [session?.user.isSuperAdmin])

  if (loading) return <LoadingState />
  if (error || !overview || !session?.user.isSuperAdmin) {
    return (
      <ErrorState title="Unable to load automation" message="Owner access required." />
    )
  }

  return (
    <div>
      <PageHeader
        title="Automation monitoring"
        description="Platform-wide scheduler health. Tenant-private lead content is not listed."
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Active campaigns" value={overview.activeCampaigns} />
        <Stat label="Running jobs" value={overview.runningJobs} />
        <Stat label="Completed today" value={overview.completedToday} />
        <Stat label="Failed today" value={overview.failedToday} />
        <Stat label="Partial runs" value={overview.partialToday} />
        <Stat label="Provider errors" value={overview.providerErrors} />
        <Stat label="Leads generated" value={overview.leadsGeneratedToday} />
        <Stat label="Leads delivered" value={overview.leadsDeliveredToday} />
      </div>

      <p className="mb-4 text-sm text-ink-600">
        Average run time:{' '}
        {overview.averageRunTimeMs != null
          ? `${Math.round(overview.averageRunTimeMs / 1000)}s`
          : '—'}
      </p>

      <Card>
        <CardBody>
          <h2 className="font-semibold text-ink-900">Campaign health</h2>
          {overview.campaigns.length === 0 ? (
            <p className="mt-2 text-sm text-ink-500">No active automated campaigns.</p>
          ) : (
            <div className="mt-3 overflow-x-auto">
              <table className="min-w-full text-left text-sm">
                <thead className="text-xs uppercase text-ink-500">
                  <tr>
                    <th className="py-2 pr-3">Campaign</th>
                    <th className="py-2 pr-3">Last run</th>
                    <th className="py-2 pr-3">Next run</th>
                    <th className="py-2 pr-3">Success %</th>
                    <th className="py-2 pr-3">Avg leads/run</th>
                    <th className="py-2 pr-3">Verify %</th>
                    <th className="py-2 pr-3">Delivery %</th>
                  </tr>
                </thead>
                <tbody>
                  {overview.campaigns.map((c) => (
                    <tr key={c.campaignId} className="border-t border-ink-100">
                      <td className="py-2 pr-3 font-medium">{c.name}</td>
                      <td className="py-2 pr-3 text-ink-600">
                        {c.lastRunAt ? new Date(c.lastRunAt).toLocaleString() : '—'}
                      </td>
                      <td className="py-2 pr-3 text-ink-600">
                        {c.nextRunAt ? new Date(c.nextRunAt).toLocaleString() : '—'}
                      </td>
                      <td className="py-2 pr-3">{c.successRate ?? '—'}</td>
                      <td className="py-2 pr-3">{c.averageLeadsPerRun ?? '—'}</td>
                      <td className="py-2 pr-3">{c.verificationRate ?? '—'}</td>
                      <td className="py-2 pr-3">{c.deliveryRate ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardBody>
      </Card>
    </div>
  )
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <Card>
      <CardBody>
        <div className="text-xs uppercase tracking-wide text-ink-500">{label}</div>
        <div className="mt-1 text-2xl font-semibold text-ink-900">{value}</div>
      </CardBody>
    </Card>
  )
}
