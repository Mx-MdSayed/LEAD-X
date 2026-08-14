import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { format } from 'date-fns'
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
  Modal,
  useToast,
} from '@/components/ui'
import { useAuth } from '@/hooks/useAuth'
import { services } from '@/services'
import type { TeamMemberView } from '@/services/tenant/tenantService'
import type { Role } from '@/config/permissions'
import { ROLE_DESCRIPTIONS, ROLES } from '@/config/permissions'
import { toUserSafeError } from '@/lib/errors'

interface InviteForm {
  email: string
  role: Role
}

export function TeamPage() {
  const { can, session } = useAuth()
  const { push } = useToast()
  const [loading, setLoading] = useState(true)
  const [members, setMembers] = useState<TeamMemberView[]>([])
  const [inviteOpen, setInviteOpen] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [removeTarget, setRemoveTarget] = useState<TeamMemberView | null>(null)
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<InviteForm>({
    defaultValues: { role: 'SALES_EXECUTIVE' },
  })

  const load = async () => {
    setLoading(true)
    try {
      setMembers(await services.team.listMembers())
    } catch (error) {
      const safe = toUserSafeError(error)
      push({ title: safe.title, description: safe.message, tone: 'error' })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (can('team.view')) void load()
    else setLoading(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (!can('team.view')) {
    return (
      <EmptyState
        title="Access denied"
        description="You do not have permission to view team members."
      />
    )
  }

  const onInvite = handleSubmit(async (values) => {
    setSubmitting(true)
    try {
      const result = await services.team.inviteMember(values)
      push({
        title: 'Invitation created',
        description: result.message,
        tone: 'info',
      })
      setInviteOpen(false)
      reset({ email: '', role: 'SALES_EXECUTIVE' })
      await load()
    } catch (error) {
      const safe = toUserSafeError(error)
      push({ title: safe.title, description: safe.message, tone: 'error' })
    } finally {
      setSubmitting(false)
    }
  })

  return (
    <div>
      <PageHeader
        title="Team"
        description="Invite teammates and assign roles. Email delivery is mocked until a provider is connected."
        actions={
          can('team.invite') ? (
            <Button onClick={() => setInviteOpen(true)}>Invite member</Button>
          ) : null
        }
      />

      {loading ? <LoadingState /> : null}

      {!loading && members.length === 0 ? (
        <EmptyState title="No team members yet." description="Invite your first teammate to collaborate." />
      ) : null}

      {!loading && members.length > 0 ? (
        <>
          <div className="hidden overflow-hidden rounded-xl border border-ink-200 bg-white md:block">
            <table className="min-w-full text-left text-sm">
              <thead className="border-b border-ink-100 bg-ink-50/80 text-ink-500">
                <tr>
                  <th className="px-4 py-3 font-medium">Member</th>
                  <th className="px-4 py-3 font-medium">Email</th>
                  <th className="px-4 py-3 font-medium">Role</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">Joined</th>
                  <th className="px-4 py-3 font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {members.map((member) => (
                  <tr key={member.id} className="border-b border-ink-50">
                    <td className="px-4 py-3 font-medium text-ink-900">{member.user.fullName}</td>
                    <td className="px-4 py-3 text-ink-600">{member.user.email}</td>
                    <td className="px-4 py-3">
                      {can('team.update') && member.role !== 'OWNER' ? (
                        <select
                          className="rounded-lg border border-ink-200 px-2 py-1 text-sm"
                          value={member.role}
                          aria-label={`Role for ${member.user.fullName}`}
                          onChange={(e) => {
                            void (async () => {
                              try {
                                await services.team.updateMemberRole(
                                  member.id,
                                  e.target.value as Role,
                                )
                                await load()
                                push({ title: 'Role updated', tone: 'success' })
                              } catch (error) {
                                const safe = toUserSafeError(error)
                                push({
                                  title: safe.title,
                                  description: safe.message,
                                  tone: 'error',
                                })
                              }
                            })()
                          }}
                        >
                          {Object.values(ROLES)
                            .filter((r) => r !== 'OWNER')
                            .map((role) => (
                              <option key={role} value={role}>
                                {role}
                              </option>
                            ))}
                        </select>
                      ) : (
                        <Badge tone="brand">{member.role}</Badge>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <Badge
                        tone={
                          member.status === 'active'
                            ? 'success'
                            : member.status === 'suspended'
                              ? 'warning'
                              : 'neutral'
                        }
                      >
                        {member.status}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-ink-500">
                      {member.joinedAt
                        ? format(new Date(member.joinedAt), 'dd MMM yyyy')
                        : '—'}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-2">
                        {can('team.update') &&
                        member.role !== 'OWNER' &&
                        member.userId !== session?.user.id &&
                        member.status === 'active' ? (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                              void (async () => {
                                try {
                                  await services.team.suspendMember(member.id)
                                  await load()
                                  push({ title: 'Member suspended', tone: 'success' })
                                } catch (error) {
                                  const safe = toUserSafeError(error)
                                  push({
                                    title: safe.title,
                                    description: safe.message,
                                    tone: 'error',
                                  })
                                }
                              })()
                            }}
                          >
                            Suspend
                          </Button>
                        ) : null}
                        {can('team.remove') &&
                        member.role !== 'OWNER' &&
                        member.userId !== session?.user.id ? (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => setRemoveTarget(member)}
                          >
                            Remove
                          </Button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="space-y-3 md:hidden">
            {members.map((member) => (
              <Card key={member.id}>
                <CardBody className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold text-ink-900">{member.user.fullName}</p>
                      <p className="text-sm text-ink-500">{member.user.email}</p>
                    </div>
                    <Badge tone="brand">{member.role}</Badge>
                  </div>
                  <Badge tone={member.status === 'active' ? 'success' : 'warning'}>
                    {member.status}
                  </Badge>
                </CardBody>
              </Card>
            ))}
          </div>
        </>
      ) : null}

      <Card className="mt-4">
        <CardBody className="text-sm text-ink-600">
          <p className="font-medium text-ink-900">Role guide</p>
          <ul className="mt-2 space-y-1">
            {Object.entries(ROLE_DESCRIPTIONS).map(([role, description]) => (
              <li key={role}>
                <strong>{role}</strong>: {description}
              </li>
            ))}
          </ul>
        </CardBody>
      </Card>

      <Modal open={inviteOpen} title="Invite team member" onClose={() => setInviteOpen(false)}>
        <form className="space-y-4" onSubmit={onInvite} noValidate>
          <Input
            label="Email"
            type="email"
            error={errors.email?.message}
            {...register('email', { required: 'Email is required' })}
          />
          <div className="space-y-1.5">
            <label htmlFor="invite-role" className="block text-sm font-medium text-ink-700">
              Role
            </label>
            <select
              id="invite-role"
              className="h-10 w-full rounded-lg border border-ink-200 px-3 text-sm"
              {...register('role', { required: true })}
            >
              {Object.values(ROLES)
                .filter((r) => r !== 'OWNER')
                .map((role) => (
                  <option key={role} value={role}>
                    {role}
                  </option>
                ))}
            </select>
          </div>
          <p className="text-xs text-ink-500">
            Invitations are stored securely. Development mode does not send email and will not claim
            delivery.
          </p>
          <Button type="submit" loading={submitting} className="w-full">
            Create invitation
          </Button>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(removeTarget)}
        title="Remove team member?"
        description="They will lose access to this workspace. This does not delete their user account."
        confirmLabel="Remove"
        danger
        loading={submitting}
        onClose={() => setRemoveTarget(null)}
        onConfirm={async () => {
          if (!removeTarget) return
          setSubmitting(true)
          try {
            await services.team.removeMember(removeTarget.id)
            await load()
            push({ title: 'Member removed', tone: 'success' })
            setRemoveTarget(null)
          } catch (error) {
            const safe = toUserSafeError(error)
            push({ title: safe.title, description: safe.message, tone: 'error' })
          } finally {
            setSubmitting(false)
          }
        }}
      />
    </div>
  )
}
