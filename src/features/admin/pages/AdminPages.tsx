import { PlaceholderPage } from '@/components/common/PlaceholderPage'
import { PageHeader } from '@/components/common/PageHeader'
import { Card, CardBody } from '@/components/ui'
import { seedData } from '@/data/seed'
import { getActivePlans } from '@/config/plans'

export function AdminOverviewPage() {
  return (
    <div>
      <PageHeader
        title="Admin overview"
        description="Super Admin control plane architecture. Feature implementations arrive later."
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
  return <PlaceholderPage title="Tenants" description="Manage workspaces and isolation." />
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
  return (
    <PlaceholderPage
      title="Plans"
      description="Configure prices, campaign limits, credit limits, and features."
    />
  )
}

export function AdminCreditsPage() {
  return (
    <PlaceholderPage
      title="Credits"
      description="Configure monthly credit allocations and inspect transactions."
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
  return (
    <PlaceholderPage
      title="Activity logs"
      description="Audit trail for registration, campaigns, exports, credits, and team changes."
    />
  )
}
