import type { ReactNode } from 'react'
import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { PageHeader } from '@/components/common/PageHeader'
import {
  Badge,
  Button,
  Card,
  CardBody,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  Textarea,
  useToast,
} from '@/components/ui'
import { useAuth } from '@/hooks/useAuth'
import { services } from '@/services'
import type { BusinessListItem, BusinessMember, BusinessOffering } from '@/types'
import { toUserSafeError } from '@/lib/errors'
import { BUSINESS_TYPE_OPTIONS } from '@/config/businessTypes'

type Section = 'general' | 'offerings' | 'team' | 'defaults' | 'leads' | 'notifications'

export function BusinessSettingsPage() {
  const { businessId } = useParams()
  const { can } = useAuth()
  const { push } = useToast()
  const [section, setSection] = useState<Section>('general')
  const [loading, setLoading] = useState(true)
  const [business, setBusiness] = useState<BusinessListItem | null>(null)
  const [offerings, setOfferings] = useState<BusinessOffering[]>([])
  const [members, setMembers] = useState<BusinessMember[]>([])
  const [error, setError] = useState(false)
  const [busy, setBusy] = useState(false)
  const [offeringName, setOfferingName] = useState('')
  const [offeringType, setOfferingType] = useState<'PRODUCT' | 'SERVICE'>('PRODUCT')

  const load = async () => {
    if (!businessId) return
    setLoading(true)
    setError(false)
    try {
      const [b, o, m] = await Promise.all([
        services.businesses.getBusiness(businessId),
        services.businesses.listOfferings(businessId),
        services.businesses.listMembers(businessId),
      ])
      setBusiness(b)
      setOfferings(o)
      setMembers(m)
    } catch {
      setError(true)
      setBusiness(null)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [businessId])

  if (loading) return <LoadingState />
  if (error || !business) {
    return (
      <ErrorState
        title="Business not found"
        message="This business is missing or outside your workspace."
        action={
          <Link to="/app/businesses" className="text-sm font-medium text-brand-700 hover:underline">
            Back to businesses
          </Link>
        }
      />
    )
  }

  const saveGeneral = async () => {
    if (!can('business.update')) return
    setBusy(true)
    try {
      await services.businesses.updateBusiness(business.id, {
        name: business.name,
        businessType: business.businessType,
        businessTypeCustom: business.businessTypeCustom,
        industry: business.industry,
        country: business.country ?? 'India',
        description: business.description,
        website: business.website,
        contactEmail: business.contactEmail,
        contactPhone: business.contactPhone,
        city: business.city,
        state: business.state,
        targetMarket: business.targetMarket,
      })
      push({ title: 'Business updated', tone: 'success' })
      await load()
    } catch (err) {
      const safe = toUserSafeError(err)
      push({ title: safe.title, description: safe.message, tone: 'error' })
    } finally {
      setBusy(false)
    }
  }

  const saveDefaults = async () => {
    if (!can('business.update')) return
    setBusy(true)
    try {
      await services.businesses.updateBusiness(business.id, {
        campaignDefaults: business.campaignDefaults,
      })
      push({ title: 'Campaign defaults saved', tone: 'success' })
    } catch (err) {
      const safe = toUserSafeError(err)
      push({ title: safe.title, description: safe.message, tone: 'error' })
    } finally {
      setBusy(false)
    }
  }

  const addOffering = async () => {
    if (!offeringName.trim()) return
    setBusy(true)
    try {
      await services.businesses.addOffering({
        businessId: business.id,
        type: offeringType,
        name: offeringName,
      })
      setOfferingName('')
      await load()
    } catch (err) {
      const safe = toUserSafeError(err)
      push({ title: safe.title, description: safe.message, tone: 'error' })
    } finally {
      setBusy(false)
    }
  }

  const sections: Array<{ id: Section; label: string }> = [
    { id: 'general', label: 'General' },
    { id: 'offerings', label: 'Products & Services' },
    { id: 'team', label: 'Team' },
    { id: 'defaults', label: 'Campaign Defaults' },
    { id: 'leads', label: 'Lead Settings' },
    { id: 'notifications', label: 'Notifications' },
  ]

  return (
    <div>
      <PageHeader
        title={`${business.name} · Settings`}
        description="Business settings only. Billing remains at the tenant/workspace level."
        actions={
          <Link to={`/app/businesses/${business.id}`}>
            <Button variant="outline">Back to business</Button>
          </Link>
        }
      />

      <div className="mb-4 flex flex-wrap gap-2">
        {sections.map((s) => (
          <button
            key={s.id}
            type="button"
            className={`rounded-lg px-3 py-1.5 text-sm ${
              section === s.id ? 'bg-brand-700 text-white' : 'bg-ink-100 text-ink-700'
            }`}
            onClick={() => setSection(s.id)}
          >
            {s.label}
          </button>
        ))}
      </div>

      {section === 'general' ? (
        <Card>
          <CardBody className="grid gap-3 sm:grid-cols-2">
            <Field label="Name">
              <Input
                value={business.name}
                onChange={(e) => setBusiness({ ...business, name: e.target.value })}
                disabled={!can('business.update')}
              />
            </Field>
            <Field label="Business type">
              <select
                className="w-full rounded-lg border border-ink-200 px-3 py-2 text-sm"
                value={business.businessType}
                onChange={(e) => setBusiness({ ...business, businessType: e.target.value })}
                disabled={!can('business.update')}
              >
                {BUSINESS_TYPE_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Industry">
              <Input
                value={business.industry}
                onChange={(e) => setBusiness({ ...business, industry: e.target.value })}
                disabled={!can('business.update')}
              />
            </Field>
            <Field label="Website">
              <Input
                value={business.website ?? ''}
                onChange={(e) => setBusiness({ ...business, website: e.target.value })}
                disabled={!can('business.update')}
              />
            </Field>
            <Field label="Contact email">
              <Input
                value={business.contactEmail ?? ''}
                onChange={(e) => setBusiness({ ...business, contactEmail: e.target.value })}
                disabled={!can('business.update')}
              />
            </Field>
            <Field label="Contact phone">
              <Input
                value={business.contactPhone ?? ''}
                onChange={(e) => setBusiness({ ...business, contactPhone: e.target.value })}
                disabled={!can('business.update')}
              />
            </Field>
            <div className="sm:col-span-2">
              <Field label="Description">
                <Textarea
                  value={business.description}
                  onChange={(e) => setBusiness({ ...business, description: e.target.value })}
                  disabled={!can('business.update')}
                />
              </Field>
            </div>
            {can('business.update') ? (
              <div className="sm:col-span-2">
                <Button disabled={busy} onClick={() => void saveGeneral()}>
                  Save changes
                </Button>
              </div>
            ) : null}
          </CardBody>
        </Card>
      ) : null}

      {section === 'offerings' ? (
        <Card>
          <CardBody className="space-y-4">
            <ul className="space-y-2 text-sm">
              {offerings.map((o) => (
                <li key={o.id} className="flex items-center justify-between rounded-lg border border-ink-100 px-3 py-2">
                  <span>
                    {o.name}{' '}
                    <Badge className="ml-2" tone="neutral">
                      {o.type}
                    </Badge>
                  </span>
                </li>
              ))}
              {offerings.length === 0 ? (
                <EmptyState title="No offerings yet" description="Add products or services for this business." />
              ) : null}
            </ul>
            {can('business.update') ? (
              <div className="flex flex-wrap gap-2">
                <select
                  className="rounded-lg border border-ink-200 px-3 py-2 text-sm"
                  value={offeringType}
                  onChange={(e) => setOfferingType(e.target.value as 'PRODUCT' | 'SERVICE')}
                >
                  <option value="PRODUCT">Product</option>
                  <option value="SERVICE">Service</option>
                </select>
                <Input
                  className="min-w-[12rem] flex-1"
                  placeholder="Name"
                  value={offeringName}
                  onChange={(e) => setOfferingName(e.target.value)}
                />
                <Button disabled={busy} onClick={() => void addOffering()}>
                  Add
                </Button>
              </div>
            ) : null}
          </CardBody>
        </Card>
      ) : null}

      {section === 'team' ? (
        <Card>
          <CardBody>
            <p className="mb-3 text-sm text-ink-600">
              Business-level roles (BUSINESS_ADMIN, CAMPAIGN_MANAGER, SALES_USER, VIEWER). Tenant
              owners/admins can manage all businesses.
            </p>
            <ul className="space-y-2 text-sm">
              {members.map((m) => (
                <li key={m.id} className="flex justify-between rounded-lg border border-ink-100 px-3 py-2">
                  <span>{m.userId}</span>
                  <Badge>{m.role}</Badge>
                </li>
              ))}
              {members.length === 0 ? (
                <EmptyState
                  title="No business members assigned"
                  description="Tenant members without assignments can still access businesses until assignments are configured."
                />
              ) : null}
            </ul>
          </CardBody>
        </Card>
      ) : null}

      {section === 'defaults' ? (
        <Card>
          <CardBody className="grid gap-3 sm:grid-cols-2">
            <Field label="Timezone">
              <Input
                value={business.campaignDefaults.timezone}
                onChange={(e) =>
                  setBusiness({
                    ...business,
                    campaignDefaults: {
                      ...business.campaignDefaults,
                      timezone: e.target.value,
                    },
                  })
                }
              />
            </Field>
            <Field label="Default daily lead limit">
              <Input
                type="number"
                value={business.campaignDefaults.defaultDailyLeadLimit ?? ''}
                onChange={(e) =>
                  setBusiness({
                    ...business,
                    campaignDefaults: {
                      ...business.campaignDefaults,
                      defaultDailyLeadLimit: e.target.value ? Number(e.target.value) : null,
                    },
                  })
                }
              />
            </Field>
            <label className="flex items-center gap-2 text-sm sm:col-span-2">
              <input
                type="checkbox"
                checked={business.campaignDefaults.defaultNotificationEnabled}
                onChange={(e) =>
                  setBusiness({
                    ...business,
                    campaignDefaults: {
                      ...business.campaignDefaults,
                      defaultNotificationEnabled: e.target.checked,
                    },
                  })
                }
              />
              Default notifications enabled
            </label>
            {can('business.update') ? (
              <div className="sm:col-span-2">
                <Button disabled={busy} onClick={() => void saveDefaults()}>
                  Save defaults
                </Button>
              </div>
            ) : null}
          </CardBody>
        </Card>
      ) : null}

      {section === 'leads' || section === 'notifications' ? (
        <Card>
          <CardBody className="text-sm text-ink-600">
            {section === 'leads'
              ? 'Lead visibility is scoped to this business. Cross-business sharing is disabled by default.'
              : 'Notification preferences inherit tenant settings; campaign runs can override per schedule.'}
            <p className="mt-2 text-ink-500">Billing is managed at /app/billing (tenant level).</p>
          </CardBody>
        </Card>
      ) : null}
    </div>
  )
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block text-ink-500">{label}</span>
      {children}
    </label>
  )
}
