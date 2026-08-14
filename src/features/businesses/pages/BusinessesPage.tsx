import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Plus, Search } from 'lucide-react'
import { PageHeader } from '@/components/common/PageHeader'
import {
  Badge,
  Button,
  Card,
  CardBody,
  ConfirmDialog,
  EmptyState,
  Input,
  LoadingState,
  useToast,
} from '@/components/ui'
import { useAuth } from '@/hooks/useAuth'
import { services } from '@/services'
import type { BusinessListItem } from '@/types'
import { toUserSafeError } from '@/lib/errors'
import { debounce } from '@/utils'

export function BusinessesPage() {
  const { can, switchBusiness, activeBusinessId, refreshBusinesses } = useAuth()
  const { push } = useToast()
  const [loading, setLoading] = useState(true)
  const [includeArchived, setIncludeArchived] = useState(false)
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState('')
  const [rows, setRows] = useState<BusinessListItem[]>([])
  const [archiveTarget, setArchiveTarget] = useState<BusinessListItem | null>(null)
  const [busy, setBusy] = useState(false)

  const debouncedSetQuery = useMemo(() => debounce((value: string) => setQuery(value), 250), [])

  const load = async () => {
    setLoading(true)
    try {
      const data = await services.businesses.listBusinesses({
        includeArchived,
        search: query,
      })
      setRows(data)
    } catch (error) {
      const safe = toUserSafeError(error)
      push({ title: safe.title, description: safe.message, tone: 'error' })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [includeArchived, query])

  return (
    <div>
      <PageHeader
        title="Businesses"
        description="Manage multiple businesses in one workspace. Campaigns and leads stay separated."
        actions={
          can('business.create') ? (
            <Link to="/app/businesses/new">
              <Button>
                <Plus className="h-4 w-4" />
                Create business
              </Button>
            </Link>
          ) : null
        }
      />

      <Card className="mb-4">
        <CardBody className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
            <Input
              className="pl-9"
              placeholder="Search businesses…"
              aria-label="Search businesses"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value)
                debouncedSetQuery(e.target.value)
              }}
            />
          </div>
          <label className="flex items-center gap-2 text-sm text-ink-600">
            <input
              type="checkbox"
              checked={includeArchived}
              onChange={(e) => setIncludeArchived(e.target.checked)}
            />
            Show archived
          </label>
        </CardBody>
      </Card>

      {loading ? <LoadingState /> : null}

      {!loading && rows.length === 0 ? (
        <EmptyState
          title="You haven't added a business yet."
          description="Create a business profile to organize campaigns and leads."
          action={
            can('business.create') ? (
              <Link to="/app/businesses/new">
                <Button>+ Create Your First Business</Button>
              </Link>
            ) : null
          }
        />
      ) : null}

      {!loading && rows.length > 0 ? (
        <>
          <div className="hidden overflow-hidden rounded-xl border border-ink-200 bg-white md:block">
            <table className="min-w-full text-left text-sm">
              <thead className="border-b border-ink-100 bg-ink-50/80 text-ink-500">
                <tr>
                  <th className="px-4 py-3 font-medium">Business</th>
                  <th className="px-4 py-3 font-medium">Type</th>
                  <th className="px-4 py-3 font-medium">Location</th>
                  <th className="px-4 py-3 font-medium">Campaigns</th>
                  <th className="px-4 py-3 font-medium">Leads</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((biz) => (
                  <tr key={biz.id} className="border-b border-ink-50">
                    <td className="px-4 py-3">
                      <Link
                        to={`/app/businesses/${biz.id}`}
                        className="font-semibold text-ink-900 hover:text-brand-700"
                      >
                        {biz.name}
                      </Link>
                      <p className="text-xs text-ink-500">{biz.industry}</p>
                    </td>
                    <td className="px-4 py-3 text-ink-600">{biz.businessType}</td>
                    <td className="px-4 py-3 text-ink-600">
                      {[biz.city, biz.state, biz.country].filter(Boolean).join(', ') || '—'}
                    </td>
                    <td className="px-4 py-3">{biz.campaignCount}</td>
                    <td className="px-4 py-3">{biz.leadCount}</td>
                    <td className="px-4 py-3">
                      <Badge tone={biz.status === 'active' ? 'success' : 'neutral'}>
                        {biz.status}
                      </Badge>
                      {biz.id === activeBusinessId ? (
                        <Badge className="ml-1" tone="brand">
                          active
                        </Badge>
                      ) : null}
                    </td>
                    <td className="px-4 py-3">
                      <BusinessActions
                        biz={biz}
                        onSetActive={async () => {
                          const ok = await switchBusiness(biz.id)
                          push({
                            title: ok ? 'Business switched' : 'Switch failed',
                            description: ok
                              ? `${biz.name} is now active.`
                              : 'Could not switch to that business.',
                            tone: ok ? 'success' : 'error',
                          })
                        }}
                        onArchive={() => setArchiveTarget(biz)}
                        onRestore={async () => {
                          setBusy(true)
                          try {
                            await services.businesses.restoreBusiness(biz.id)
                            await refreshBusinesses()
                            await load()
                            push({ title: 'Business restored', tone: 'success' })
                          } catch (error) {
                            const safe = toUserSafeError(error)
                            push({ title: safe.title, description: safe.message, tone: 'error' })
                          } finally {
                            setBusy(false)
                          }
                        }}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="space-y-3 md:hidden">
            {rows.map((biz) => (
              <Card key={biz.id}>
                <CardBody className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <Link
                        to={`/app/businesses/${biz.id}`}
                        className="font-semibold text-ink-900"
                      >
                        {biz.name}
                      </Link>
                      <p className="text-sm text-ink-500">
                        {biz.businessType} · {biz.industry}
                      </p>
                    </div>
                    <Badge tone={biz.status === 'active' ? 'success' : 'neutral'}>
                      {biz.status}
                    </Badge>
                  </div>
                  <p className="text-sm text-ink-600">
                    {[biz.city, biz.country].filter(Boolean).join(', ') || 'No location'} ·{' '}
                    {biz.campaignCount} campaigns · {biz.leadCount} leads
                  </p>
                  <BusinessActions
                    biz={biz}
                    onSetActive={async () => {
                      await switchBusiness(biz.id)
                    }}
                    onArchive={() => setArchiveTarget(biz)}
                    onRestore={async () => {
                      await services.businesses.restoreBusiness(biz.id)
                      await refreshBusinesses()
                      await load()
                    }}
                  />
                </CardBody>
              </Card>
            ))}
          </div>
        </>
      ) : null}

      <ConfirmDialog
        open={Boolean(archiveTarget)}
        title="Archive business?"
        description="Archived businesses cannot create new campaigns or run lead generation. Historical data remains accessible."
        confirmLabel="Archive"
        danger
        loading={busy}
        onClose={() => setArchiveTarget(null)}
        onConfirm={async () => {
          if (!archiveTarget) return
          setBusy(true)
          try {
            await services.businesses.archiveBusiness(archiveTarget.id)
            await refreshBusinesses()
            await load()
            push({ title: 'Business archived', tone: 'success' })
            setArchiveTarget(null)
          } catch (error) {
            const safe = toUserSafeError(error)
            push({ title: safe.title, description: safe.message, tone: 'error' })
          } finally {
            setBusy(false)
          }
        }}
      />
    </div>
  )
}

function BusinessActions({
  biz,
  onSetActive,
  onArchive,
  onRestore,
}: {
  biz: BusinessListItem
  onSetActive: () => void
  onArchive: () => void
  onRestore: () => void
}) {
  const { can, refreshBusinesses } = useAuth()
  const { push } = useToast()
  return (
    <div className="flex flex-wrap gap-2">
      {biz.status === 'active' || biz.status === 'paused' ? (
        <Button size="sm" variant="outline" onClick={onSetActive}>
          Set active
        </Button>
      ) : null}
      {can('business.update') ? (
        <Link to={`/app/businesses/${biz.id}/settings`}>
          <Button size="sm" variant="ghost">
            Settings
          </Button>
        </Link>
      ) : null}
      {can('business.update') ? (
        <Link to={`/app/businesses/${biz.id}/edit`}>
          <Button size="sm" variant="ghost">
            Edit
          </Button>
        </Link>
      ) : null}
      {biz.status === 'active' && can('business.update') ? (
        <Button
          size="sm"
          variant="ghost"
          onClick={() => {
            void services.businesses.pauseBusiness(biz.id).then(async () => {
              await refreshBusinesses()
              push({ title: 'Business paused', tone: 'info' })
            })
          }}
        >
          Pause
        </Button>
      ) : null}
      {biz.status === 'paused' && can('business.update') ? (
        <Button
          size="sm"
          variant="ghost"
          onClick={() => {
            void services.businesses.resumeBusiness(biz.id).then(async () => {
              await refreshBusinesses()
              push({ title: 'Business resumed', tone: 'success' })
            })
          }}
        >
          Resume
        </Button>
      ) : null}
      {biz.status !== 'archived' && can('business.archive') ? (
        <Button size="sm" variant="ghost" onClick={onArchive}>
          Archive
        </Button>
      ) : null}
      {biz.status === 'archived' && can('business.restore') ? (
        <Button size="sm" variant="ghost" onClick={onRestore}>
          Restore
        </Button>
      ) : null}
    </div>
  )
}
