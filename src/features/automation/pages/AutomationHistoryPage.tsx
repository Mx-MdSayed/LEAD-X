import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { PageHeader } from '@/components/common/PageHeader'
import { Badge, Card, CardBody, EmptyState, LoadingState } from '@/components/ui'
import { services } from '@/services'
import type { AutomationRun } from '@/types'
import { seedData } from '@/data/seed'

/**
 * /app/automation/history — daily automation run log (Prompt 13).
 */
export function AutomationHistoryPage() {
  const [loading, setLoading] = useState(true)
  const [runs, setRuns] = useState<AutomationRun[]>([])

  useEffect(() => {
    void (async () => {
      setLoading(true)
      try {
        setRuns(await services.automation.listRuns({ limit: 100 }))
      } finally {
        setLoading(false)
      }
    })()
  }, [])

  if (loading) return <LoadingState />

  return (
    <div>
      <PageHeader
        title="Automation history"
        description="Daily automatic lead generation runs. Counts reflect discovered and delivered leads — not guaranteed conversions."
      />

      {runs.length === 0 ? (
        <EmptyState
          title="No automation runs yet"
          description="Activate a campaign with automation enabled to see daily history here."
        />
      ) : (
        <Card>
          <CardBody className="overflow-x-auto p-0">
            <table className="min-w-full text-left text-sm">
              <thead className="border-b border-ink-100 bg-ink-50 text-xs uppercase text-ink-500">
                <tr>
                  <th className="px-4 py-3">Campaign</th>
                  <th className="px-4 py-3">Run date</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Discovered</th>
                  <th className="px-4 py-3">Verified</th>
                  <th className="px-4 py-3">Qualified</th>
                  <th className="px-4 py-3">Delivered</th>
                  <th className="px-4 py-3">Duration</th>
                </tr>
              </thead>
              <tbody>
                {runs.map((run) => {
                  const campaign = seedData.campaigns.find((c) => c.id === run.campaignId)
                  const durationMs =
                    run.startedAt && run.completedAt
                      ? new Date(run.completedAt).getTime() - new Date(run.startedAt).getTime()
                      : null
                  return (
                    <tr key={run.id} className="border-b border-ink-50">
                      <td className="px-4 py-3">
                        <Link
                          className="font-medium text-brand-700 hover:underline"
                          to={`/app/campaigns/${run.campaignId}/automation`}
                        >
                          {campaign?.name ?? run.campaignId}
                        </Link>
                        <div className="text-xs text-ink-500">{run.triggeredBy}</div>
                      </td>
                      <td className="px-4 py-3">{run.runDate}</td>
                      <td className="px-4 py-3">
                        <Badge
                          tone={
                            run.status === 'COMPLETED'
                              ? 'success'
                              : run.status === 'PARTIAL'
                                ? 'warning'
                                : run.status === 'FAILED'
                                  ? 'danger'
                                  : 'neutral'
                          }
                        >
                          {run.status}
                        </Badge>
                      </td>
                      <td className="px-4 py-3">{run.discoveredLeads}</td>
                      <td className="px-4 py-3">{run.verifiedLeads}</td>
                      <td className="px-4 py-3">{run.qualifiedLeads}</td>
                      <td className="px-4 py-3">{run.deliveredLeads}</td>
                      <td className="px-4 py-3 text-ink-500">
                        {durationMs != null ? `${Math.round(durationMs / 1000)}s` : '—'}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </CardBody>
        </Card>
      )}
    </div>
  )
}
