import { useEffect, useState } from 'react'
import { PageHeader } from '@/components/common/PageHeader'
import { Card, CardBody, LoadingState, ErrorState } from '@/components/ui'
import { services } from '@/services'
import type { AiModelConfig, AiProviderHealthStats, OwnerAiAnalytics } from '@/types'
import { seedData } from '@/data/seed'

/**
 * Platform owner AI analytics — no customer lead payloads.
 */
export function OwnerAiPage() {
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [analytics, setAnalytics] = useState<OwnerAiAnalytics | null>(null)
  const [health, setHealth] = useState<AiProviderHealthStats[]>([])
  const [models, setModels] = useState<AiModelConfig[]>([])

  useEffect(() => {
    void (async () => {
      setLoading(true)
      setError(false)
      try {
        services.aiUsage.ensureDefaultModels()
        const [a, h] = await Promise.all([
          services.aiUsage.getOwnerAnalytics(),
          Promise.resolve(services.aiUsage.listHealth()),
        ])
        setAnalytics(a)
        setHealth(h)
        setModels([...seedData.aiModelConfigs])
      } catch {
        setError(true)
      } finally {
        setLoading(false)
      }
    })()
  }, [])

  if (loading) return <LoadingState />
  if (error || !analytics) {
    return <ErrorState title="Unable to load AI analytics" message="Owner access required." />
  }

  return (
    <div>
      <PageHeader
        title="AI platform"
        description="Provider health, usage, and model configuration. API secrets are never shown. Customer lead content is not listed here."
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-4">
        <Stat label="AI jobs" value={analytics.totalJobs} />
        <Stat label="Requests" value={analytics.totalRequests} />
        <Stat label="Failed" value={analytics.failed} />
        <Stat label="Credits consumed" value={analytics.creditsConsumed} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardBody>
            <h2 className="font-semibold text-ink-900">Provider health</h2>
            {health.length === 0 ? (
              <p className="mt-2 text-sm text-ink-500">No provider traffic yet.</p>
            ) : (
              <ul className="mt-3 space-y-2 text-sm">
                {health.map((h) => (
                  <li key={h.provider} className="rounded-lg border border-ink-100 px-3 py-2">
                    <div className="font-medium">{h.provider}</div>
                    <div className="text-ink-600">
                      ok {h.successCount} · fail {h.failureCount} · rate-limit {h.rateLimitHits} ·
                      latency Σ {h.totalLatencyMs}ms
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardBody>
            <h2 className="font-semibold text-ink-900">Models</h2>
            <p className="mt-1 text-xs text-ink-500">
              Cost/credit configuration for owners. Secrets stay server-side (`hasSecret` flag only).
            </p>
            <ul className="mt-3 space-y-2 text-sm">
              {models.map((m) => (
                <li key={m.id} className="rounded-lg border border-ink-100 px-3 py-2">
                  <div className="font-medium">
                    {m.provider} / {m.modelName}
                  </div>
                  <div className="text-ink-600">
                    {m.purpose} · {m.active ? 'active' : 'disabled'} · credit cost {m.creditCost} ·
                    unit cost {m.costPerUnit}
                    {m.hasSecret ? ' · secret configured' : ' · no secret stored in config'}
                  </div>
                </li>
              ))}
            </ul>
          </CardBody>
        </Card>
      </div>

      <Card className="mt-4">
        <CardBody>
          <h2 className="font-semibold text-ink-900">Provider / model usage</h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 text-sm">
            <div>
              <h3 className="text-ink-500">By provider</h3>
              <ul className="mt-1 space-y-1">
                {analytics.byProvider.map((p) => (
                  <li key={p.provider}>
                    {p.provider}: {p.requests} req · {p.failures} fail
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <h3 className="text-ink-500">By model</h3>
              <ul className="mt-1 space-y-1">
                {analytics.byModel.map((m) => (
                  <li key={m.model}>
                    {m.model}: {m.requests}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </CardBody>
      </Card>
    </div>
  )
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <Card>
      <CardBody>
        <div className="text-xs text-ink-500">{label}</div>
        <div className="text-2xl font-semibold text-ink-900">{value}</div>
      </CardBody>
    </Card>
  )
}
