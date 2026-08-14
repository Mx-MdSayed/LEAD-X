import { useEffect, useState } from 'react'
import { PageHeader } from '@/components/common/PageHeader'
import { Button, Card, CardBody, LoadingState, useToast } from '@/components/ui'
import { services } from '@/services'
import type { PlatformDiscoveryMetrics } from '@/types'
import { toUserSafeError } from '@/lib/errors'
import { useAuth } from '@/hooks/useAuth'

export function OwnerDiscoveryPage() {
  const { session } = useAuth()
  const { push } = useToast()
  const [loading, setLoading] = useState(true)
  const [metrics, setMetrics] = useState<PlatformDiscoveryMetrics | null>(null)
  const [providers, setProviders] = useState<
    Awaited<ReturnType<typeof services.discoveryProviders.listConfigs>>
  >([])
  const [testResult, setTestResult] = useState<string | null>(null)

  const load = async () => {
    setLoading(true)
    try {
      const [m, configs] = await Promise.all([
        services.discoveryAnalytics.getPlatformMetrics(),
        Promise.resolve(services.discoveryProviders.listConfigs()),
      ])
      setMetrics(m)
      setProviders(configs)
    } catch (error) {
      const safe = toUserSafeError(error)
      push({ title: safe.title, description: safe.message, tone: 'error' })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (!session?.user.isSuperAdmin) {
      setLoading(false)
      return
    }
    void load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.user.isSuperAdmin])

  if (!session?.user.isSuperAdmin) {
    return (
      <div>
        <PageHeader
          title="Platform discovery"
          description="Restricted to platform owners. Tenant customers cannot access cross-tenant discovery metrics."
        />
      </div>
    )
  }

  if (loading) return <LoadingState />

  return (
    <div>
      <PageHeader
        title="Platform discovery"
        description="Aggregated discovery jobs, provider usage and health. Secrets are never shown."
      />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Metric label="Total jobs" value={String(metrics?.totalJobs ?? 0)} />
        <Metric label="Successful" value={String(metrics?.successfulJobs ?? 0)} />
        <Metric label="Failed" value={String(metrics?.failedJobs ?? 0)} />
        <Metric label="Leads found" value={String(metrics?.leadsFound ?? 0)} />
        <Metric label="New leads" value={String(metrics?.newLeads ?? 0)} />
        <Metric label="Duplicates" value={String(metrics?.duplicates ?? 0)} />
        <Metric label="Rejected" value={String(metrics?.rejected ?? 0)} />
      </div>

      <Card className="mt-4">
        <CardBody>
          <h2 className="mb-3 font-semibold text-ink-900">Provider usage</h2>
          <ul className="space-y-2 text-sm">
            {(metrics?.providerUsage ?? []).map((p) => (
              <li key={p.provider} className="flex justify-between">
                <span>{p.provider}</span>
                <span>
                  {p.requests} requests · {p.records} records
                </span>
              </li>
            ))}
            {!metrics?.providerUsage.length ? (
              <li className="text-ink-500">No provider usage recorded yet.</li>
            ) : null}
          </ul>
        </CardBody>
      </Card>

      <Card className="mt-4">
        <CardBody>
          <h2 className="mb-3 font-semibold text-ink-900">Provider configuration</h2>
          <ul className="space-y-3 text-sm">
            {providers.map((p) => (
              <li
                key={p.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-ink-100 px-3 py-2"
              >
                <div>
                  <p className="font-medium">{p.provider}</p>
                  <p className="text-ink-500">
                    {p.category} · {p.status} · {p.enabled ? 'enabled' : 'disabled'}
                    {p.hasSecret ? ' · secret configured (masked)' : ' · no secret'}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    void services.discoveryProviders.testConnection(p.provider).then((r) => {
                      setTestResult(`${p.provider}: ${r.status} — ${r.message}`)
                    })
                  }}
                >
                  Test connection
                </Button>
              </li>
            ))}
          </ul>
          {testResult ? <p className="mt-3 text-sm text-ink-600">{testResult}</p> : null}
        </CardBody>
      </Card>

      <Card className="mt-4">
        <CardBody>
          <h2 className="mb-3 font-semibold text-ink-900">Provider health</h2>
          <ul className="space-y-2 text-sm">
            {(metrics?.providerHealth ?? []).map((h) => (
              <li key={h.provider} className="flex justify-between gap-4">
                <span>{h.provider}</span>
                <span>
                  success {(h.successRate * 100).toFixed(0)}% · avg {h.averageLatencyMs}ms · rate
                  limits {h.rateLimitHits}
                </span>
              </li>
            ))}
            {!metrics?.providerHealth.length ? (
              <li className="text-ink-500">No health samples yet.</li>
            ) : null}
          </ul>
        </CardBody>
      </Card>
    </div>
  )
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <Card>
      <CardBody>
        <p className="text-sm text-ink-500">{label}</p>
        <p className="mt-1 font-display text-2xl font-semibold text-ink-950">{value}</p>
      </CardBody>
    </Card>
  )
}
