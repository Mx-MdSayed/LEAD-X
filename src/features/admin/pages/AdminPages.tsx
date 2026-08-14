import { useState } from 'react'
import { PlaceholderPage } from '@/components/common/PlaceholderPage'
import { PageHeader } from '@/components/common/PageHeader'
import { Button, Card, CardBody, Input, useToast } from '@/components/ui'
import { seedData } from '@/data/seed'
import { formatPrice, getActivePlans, planCatalog, type PlanId } from '@/config/plans'
import { services } from '@/services'
import { toUserSafeError } from '@/lib/errors'

export function AdminOverviewPage() {
  return (
    <div>
      <PageHeader
        title="Admin overview"
        description="Super Admin control plane. Platform billing is under /admin/billing."
      />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Metric label="Users" value={seedData.users.length} />
        <Metric label="Tenants" value={seedData.tenants.length} />
        <Metric label="Businesses" value={seedData.businesses.length} />
        <Metric label="Plans" value={getActivePlans().length} />
      </div>
    </div>
  )
}

function Metric({ label, value }: { label: string; value: number }) {
  return (
    <Card>
      <CardBody>
        <p className="text-sm text-ink-500">{label}</p>
        <p className="mt-1 font-display text-3xl font-semibold text-ink-950">{value}</p>
      </CardBody>
    </Card>
  )
}

export function AdminUsersPage() {
  return <PlaceholderPage title="Users" description="Manage platform users." />
}

export function AdminTenantsPage() {
  const { push } = useToast()
  const [tenants, setTenants] = useState(seedData.tenants)
  const [busy, setBusy] = useState<string | null>(null)

  const reload = () => setTenants([...seedData.tenants])

  return (
    <div>
      <PageHeader
        title="Tenants"
        description="Platform-wide workspace isolation. Suspend blocks lead generation, automation, AI, verification, and exports."
      />
      <Card>
        <CardBody className="overflow-x-auto p-0">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-ink-100 bg-ink-50 text-xs uppercase text-ink-500">
              <tr>
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Slug</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Actions</th>
              </tr>
            </thead>
            <tbody>
              {tenants.map((t) => (
                <tr key={t.id} className="border-b border-ink-50">
                  <td className="px-4 py-3 font-medium">{t.name}</td>
                  <td className="px-4 py-3 text-ink-500">{t.slug}</td>
                  <td className="px-4 py-3">{t.status}</td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-2">
                      {t.status !== 'suspended' ? (
                        <Button
                          size="sm"
                          variant="outline"
                          loading={busy === t.id}
                          onClick={() => {
                            void (async () => {
                              setBusy(t.id)
                              try {
                                await services.platformTenants.suspendTenant(t.id)
                                reload()
                                push({ title: 'Tenant suspended', tone: 'success' })
                              } catch (error) {
                                const safe = toUserSafeError(error)
                                push({
                                  title: safe.title,
                                  description: safe.message,
                                  tone: 'error',
                                })
                              } finally {
                                setBusy(null)
                              }
                            })()
                          }}
                        >
                          Suspend
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          loading={busy === t.id}
                          onClick={() => {
                            void (async () => {
                              setBusy(t.id)
                              try {
                                await services.platformTenants.reactivateTenant(t.id)
                                reload()
                                push({ title: 'Tenant reactivated', tone: 'success' })
                              } catch (error) {
                                const safe = toUserSafeError(error)
                                push({
                                  title: safe.title,
                                  description: safe.message,
                                  tone: 'error',
                                })
                              } finally {
                                setBusy(null)
                              }
                            })()
                          }}
                        >
                          Reactivate
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardBody>
      </Card>
    </div>
  )
}

export function AdminBusinessesPage() {
  return <PlaceholderPage title="Businesses" description="Cross-tenant business profiles." />
}

export function AdminCampaignsPage() {
  return <PlaceholderPage title="Campaigns" description="Platform-wide campaign oversight." />
}

export function AdminLeadsPage() {
  return <PlaceholderPage title="Leads" description="Lead inventory monitoring." />
}

export function AdminPlansPage() {
  const { push } = useToast()
  const [plans, setPlans] = useState(getActivePlans())
  const [editing, setEditing] = useState<PlanId | null>(null)
  const [price, setPrice] = useState('')

  return (
    <div>
      <PageHeader
        title="Plans"
        description="Configure prices and allocations without code changes. Historical invoices keep charged amounts via plan versions."
      />
      <div className="grid gap-3 md:grid-cols-2">
        {plans.map((plan) => (
          <Card key={plan.id}>
            <CardBody className="space-y-2 text-sm">
              <div className="flex items-center justify-between">
                <h2 className="font-semibold text-ink-900">
                  {plan.name} ({plan.code})
                </h2>
                <span>{formatPrice(plan.monthlyPrice)}</span>
              </div>
              <p className="text-ink-500">{plan.description}</p>
              <p>
                Credits / period: {plan.periodCreditAllocation} · Campaigns:{' '}
                {plan.activeCampaignLimit ?? 'Unlimited'}
              </p>
              {editing === plan.id ? (
                <div className="flex gap-2">
                  <Input
                    label="Monthly price (INR)"
                    type="number"
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                  />
                  <Button
                    size="sm"
                    className="self-end"
                    onClick={() => {
                      void services.billing
                        .updatePlanConfig(plan.id, { monthlyPrice: Number(price) })
                        .then(() => {
                          setPlans(Object.values(planCatalog).sort((a, b) => a.sortOrder - b.sortOrder))
                          setEditing(null)
                          push({ title: 'Plan updated', tone: 'success' })
                        })
                        .catch((error) => {
                          const safe = toUserSafeError(error)
                          push({ title: safe.title, description: safe.message, tone: 'error' })
                        })
                    }}
                  >
                    Save
                  </Button>
                </div>
              ) : (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setEditing(plan.id)
                    setPrice(String(plan.monthlyPrice))
                  }}
                >
                  Edit price
                </Button>
              )}
            </CardBody>
          </Card>
        ))}
      </div>
    </div>
  )
}

export function AdminCreditsPage() {
  return (
    <PlaceholderPage
      title="Credits"
      description="Credit allocations follow plan configuration. Adjustments are available via creditService.adjust for platform owners."
    />
  )
}

export function AdminSettingsPage() {
  return (
    <PlaceholderPage
      title="System settings"
      description="API, AI, feature flags, and system configuration."
    />
  )
}

export function AdminActivityPage() {
  return <PlaceholderPage title="Activity" description="Platform audit stream." />
}
