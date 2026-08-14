import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { PageHeader } from '@/components/common/PageHeader'
import { CampaignStatusBadge } from '@/components/common/StatusBadge'
import {
  Button,
  Card,
  CardBody,
  ConfirmDialog,
  EmptyState,
  LoadingState,
  useToast,
} from '@/components/ui'
import { useAuth } from '@/hooks/useAuth'
import { services } from '@/services'
import type { CampaignListItem } from '@/types'
import { toUserSafeError } from '@/lib/errors'

export function CampaignsPage() {
  const { activeBusiness, can } = useAuth()
  const { push } = useToast()
  const [loading, setLoading] = useState(true)
  const [rows, setRows] = useState<CampaignListItem[]>([])
  const [includeArchived, setIncludeArchived] = useState(false)
  const [confirm, setConfirm] = useState<{
    id: string
    action: 'pause' | 'resume' | 'archive' | 'duplicate' | 'restore'
  } | null>(null)
  const [busy, setBusy] = useState(false)

  const load = async () => {
    setLoading(true)
    try {
      const data = await services.campaigns.listCampaigns({
        businessId: activeBusiness?.id,
        includeArchived,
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
  }, [activeBusiness?.id, includeArchived])

  const runAction = async () => {
    if (!confirm) return
    setBusy(true)
    try {
      if (confirm.action === 'pause') await services.campaigns.pauseCampaign(confirm.id)
      if (confirm.action === 'resume') await services.campaigns.resumeCampaign(confirm.id)
      if (confirm.action === 'archive') await services.campaigns.archiveCampaign(confirm.id)
      if (confirm.action === 'restore') await services.campaigns.restoreCampaign(confirm.id)
      if (confirm.action === 'duplicate') {
        const copy = await services.campaigns.duplicateCampaign(confirm.id)
        push({ title: 'Campaign duplicated', description: copy.name, tone: 'success' })
      } else {
        push({ title: `Campaign ${confirm.action}d`, tone: 'success' })
      }
      setConfirm(null)
      await load()
    } catch (error) {
      const safe = toUserSafeError(error)
      push({ title: safe.title, description: safe.message, tone: 'error' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      <PageHeader
        title="Campaigns"
        description={
          activeBusiness
            ? `Campaigns for ${activeBusiness.name}`
            : 'Lead campaigns stay separated by business profile.'
        }
        actions={
          can('campaign.create') ? (
            <Link to="/app/campaigns/new">
              <Button>New campaign</Button>
            </Link>
          ) : null
        }
      />

      <label className="mb-4 flex items-center gap-2 text-sm text-ink-600">
        <input
          type="checkbox"
          checked={includeArchived}
          onChange={(e) => setIncludeArchived(e.target.checked)}
        />
        Show archived
      </label>

      {loading ? <LoadingState /> : null}

      {!loading && rows.length === 0 ? (
        <EmptyState
          title="Create your first lead campaign."
          description="Describe a lead requirement in natural language to create your first campaign."
          action={
            can('campaign.create') ? (
              <Link to="/app/campaigns/new">
                <Button>Create campaign</Button>
              </Link>
            ) : null
          }
        />
      ) : null}

      {!loading && rows.length > 0 ? (
        <>
          <div className="hidden overflow-hidden rounded-xl border border-ink-200 bg-white lg:block">
            <table className="min-w-full text-left text-sm">
              <thead className="border-b border-ink-100 bg-ink-50/80 text-ink-500">
                <tr>
                  <th className="px-4 py-3 font-medium">Campaign</th>
                  <th className="px-4 py-3 font-medium">Business</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">Lead type</th>
                  <th className="px-4 py-3 font-medium">Location</th>
                  <th className="px-4 py-3 font-medium">Leads</th>
                  <th className="px-4 py-3 font-medium">Credits</th>
                  <th className="px-4 py-3 font-medium">Updated</th>
                  <th className="px-4 py-3 font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((campaign) => (
                  <tr key={campaign.id} className="border-b border-ink-50 align-top">
                    <td className="px-4 py-3">
                      <Link
                        to={`/app/campaigns/${campaign.id}`}
                        className="font-semibold text-ink-900 hover:text-brand-700"
                      >
                        {campaign.name}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-ink-600">{campaign.businessName}</td>
                    <td className="px-4 py-3">
                      <CampaignStatusBadge status={campaign.status} />
                    </td>
                    <td className="px-4 py-3 text-ink-600">
                      {campaign.targeting.targetLeadTypes.join(', ') || '—'}
                    </td>
                    <td className="px-4 py-3 text-ink-600">
                      {campaign.targeting.locations.slice(0, 2).join(', ') || '—'}
                    </td>
                    <td className="px-4 py-3">
                      {campaign.leadCount}
                      {campaign.verifiedLeadCount != null
                        ? ` · ${campaign.verifiedLeadCount} verified`
                        : ''}
                    </td>
                    <td className="px-4 py-3 text-ink-500">{campaign.creditsUsed}</td>
                    <td className="px-4 py-3 text-ink-500">
                      {new Date(campaign.updatedAt).toLocaleDateString()}
                    </td>
                    <td className="px-4 py-3">
                      <CampaignRowActions
                        campaign={campaign}
                        onAction={(action) => setConfirm({ id: campaign.id, action })}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="space-y-3 lg:hidden">
            {rows.map((campaign) => (
              <Card key={campaign.id}>
                <CardBody className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <Link
                      to={`/app/campaigns/${campaign.id}`}
                      className="font-semibold text-ink-900"
                    >
                      {campaign.name}
                    </Link>
                    <CampaignStatusBadge status={campaign.status} />
                  </div>
                  <p className="text-sm text-ink-500">
                    {campaign.businessName} ·{' '}
                    {campaign.targeting.targetLeadTypes.join(', ') || 'No lead type'}
                  </p>
                  <CampaignRowActions
                    campaign={campaign}
                    onAction={(action) => setConfirm({ id: campaign.id, action })}
                  />
                </CardBody>
              </Card>
            ))}
          </div>
        </>
      ) : null}

      <ConfirmDialog
        open={Boolean(confirm)}
        title={`${confirm?.action ? confirm.action[0]!.toUpperCase() + confirm.action.slice(1) : ''} campaign?`}
        description={
          confirm?.action === 'duplicate'
            ? 'Creates a new draft with the same targeting. Leads and usage are not copied.'
            : 'This updates campaign status. Existing leads are never deleted.'
        }
        confirmLabel="Confirm"
        loading={busy}
        onClose={() => setConfirm(null)}
        onConfirm={() => void runAction()}
      />
    </div>
  )
}

function CampaignRowActions({
  campaign,
  onAction,
}: {
  campaign: CampaignListItem
  onAction: (action: 'pause' | 'resume' | 'archive' | 'duplicate' | 'restore') => void
}) {
  const { can } = useAuth()
  return (
    <div className="flex flex-wrap gap-1">
      <Link to={`/app/campaigns/${campaign.id}`}>
        <Button size="sm" variant="ghost">
          View
        </Button>
      </Link>
      {can('campaign.update') && campaign.status !== 'archived' ? (
        <Link to={`/app/campaigns/${campaign.id}/edit`}>
          <Button size="sm" variant="ghost">
            Edit
          </Button>
        </Link>
      ) : null}
      {can('campaign.pause') && campaign.status === 'active' ? (
        <Button size="sm" variant="ghost" onClick={() => onAction('pause')}>
          Pause
        </Button>
      ) : null}
      {can('campaign.resume') && campaign.status === 'paused' ? (
        <Button size="sm" variant="ghost" onClick={() => onAction('resume')}>
          Resume
        </Button>
      ) : null}
      {can('campaign.duplicate') ? (
        <Button size="sm" variant="ghost" onClick={() => onAction('duplicate')}>
          Duplicate
        </Button>
      ) : null}
      {can('campaign.archive') && campaign.status !== 'archived' ? (
        <Button size="sm" variant="ghost" onClick={() => onAction('archive')}>
          Archive
        </Button>
      ) : null}
      {can('campaign.archive') && campaign.status === 'archived' ? (
        <Button size="sm" variant="ghost" onClick={() => onAction('restore')}>
          Restore
        </Button>
      ) : null}
    </div>
  )
}
