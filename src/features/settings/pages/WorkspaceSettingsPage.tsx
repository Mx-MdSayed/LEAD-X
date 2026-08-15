import { useEffect, useState } from 'react'
import { PageHeader } from '@/components/common/PageHeader'
import { Button, Card, CardBody, Input, LoadingState, useToast } from '@/components/ui'
import { useAuth } from '@/hooks/useAuth'
import { services } from '@/services'
import type { WorkspaceSettings } from '@/types'
import { toUserSafeError } from '@/lib/errors'
import { Link } from 'react-router-dom'

/**
 * /app/settings/workspace — Owner/Admin workspace preferences (Prompt 15).
 */
export function WorkspaceSettingsPage() {
  const { can } = useAuth()
  const { push } = useToast()
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [settings, setSettings] = useState<WorkspaceSettings | null>(null)

  useEffect(() => {
    if (!can('settings.view')) {
      setLoading(false)
      return
    }
    void (async () => {
      try {
        setSettings(await services.workspaceSettings.get())
      } catch (error) {
        const safe = toUserSafeError(error)
        push({ title: safe.title, description: safe.message, tone: 'error' })
      } finally {
        setLoading(false)
      }
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (!can('settings.view')) {
    return (
      <Card>
        <CardBody>You do not have permission to view workspace settings.</CardBody>
      </Card>
    )
  }

  if (loading || !settings) return <LoadingState />

  const canEdit = can('settings.update')

  return (
    <div>
      <PageHeader
        title="Workspace settings"
        description="Tenant-level defaults used by campaigns and team invitations."
        actions={
          <Link to="/app/settings">
            <Button variant="outline" size="sm">
              Back to settings
            </Button>
          </Link>
        }
      />
      <Card className="max-w-xl">
        <CardBody>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault()
              if (!canEdit || !settings) return
              void (async () => {
                setSaving(true)
                try {
                  const updated = await services.workspaceSettings.update({
                    displayName: settings.displayName,
                    defaultTimezone: settings.defaultTimezone,
                    defaultLeadQualityThreshold: settings.defaultLeadQualityThreshold,
                    defaultNotificationEnabled: settings.defaultNotificationEnabled,
                    enforceBusinessScope: settings.enforceBusinessScope,
                    invitationExpiryDays: settings.invitationExpiryDays,
                    logoUrl: settings.logoUrl,
                  })
                  setSettings(updated)
                  push({ title: 'Workspace updated', tone: 'success' })
                } catch (error) {
                  const safe = toUserSafeError(error)
                  push({ title: safe.title, description: safe.message, tone: 'error' })
                } finally {
                  setSaving(false)
                }
              })()
            }}
          >
            <Input
              label="Workspace name"
              value={settings.displayName}
              disabled={!canEdit}
              onChange={(e) => setSettings({ ...settings, displayName: e.target.value })}
            />
            <Input
              label="Logo URL"
              value={settings.logoUrl ?? ''}
              disabled={!canEdit}
              onChange={(e) =>
                setSettings({ ...settings, logoUrl: e.target.value || null })
              }
            />
            <Input
              label="Default timezone"
              value={settings.defaultTimezone}
              disabled={!canEdit}
              onChange={(e) =>
                setSettings({ ...settings, defaultTimezone: e.target.value })
              }
            />
            <Input
              label="Default lead quality threshold"
              type="number"
              value={String(settings.defaultLeadQualityThreshold)}
              disabled={!canEdit}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  defaultLeadQualityThreshold: Number(e.target.value) || 0,
                })
              }
            />
            <Input
              label="Invitation expiry (days)"
              type="number"
              value={String(settings.invitationExpiryDays)}
              disabled={!canEdit}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  invitationExpiryDays: Math.max(1, Number(e.target.value) || 7),
                })
              }
            />
            <label className="flex items-center gap-2 text-sm text-ink-700">
              <input
                type="checkbox"
                checked={settings.defaultNotificationEnabled}
                disabled={!canEdit}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    defaultNotificationEnabled: e.target.checked,
                  })
                }
              />
              Default notifications enabled
            </label>
            <label className="flex items-center gap-2 text-sm text-ink-700">
              <input
                type="checkbox"
                checked={settings.enforceBusinessScope}
                disabled={!canEdit}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    enforceBusinessScope: e.target.checked,
                  })
                }
              />
              Enforce business-level membership for non-admin roles
            </label>
            {canEdit ? (
              <Button type="submit" loading={saving}>
                Save workspace
              </Button>
            ) : null}
          </form>
        </CardBody>
      </Card>
    </div>
  )
}
