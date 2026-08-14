import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { format } from 'date-fns'
import { Link } from 'react-router-dom'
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
import type { BusinessProfile, TeamInvitation } from '@/types'
import type { Role } from '@/config/permissions'
import { ROLE_DESCRIPTIONS } from '@/config/permissions'
import { toUserSafeError } from '@/lib/errors'

interface InviteForm {
  email: string
  role: Role
  businessId: string
}

const INVITE_ROLES: Role[] = ['ADMIN', 'MANAGER', 'MEMBER', 'VIEWER']

export function TeamPage() {
  const { can, session } = useAuth()
  const { push } = useToast()
  const [loading, setLoading] = useState(true)
  const [members, setMembers] = useState<TeamMemberView[]>([])
  const [invitations, setInvitations] = useState<TeamInvitation[]>([])
  const [businesses, setBusinesses] = useState<BusinessProfile[]>([])
  const [inviteOpen, setInviteOpen] = useState(false)
  const [assignTarget, setAssignTarget] = useState<TeamMemberView | null>(null)
  const [assignBusinessId, setAssignBusinessId] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [removeTarget, setRemoveTarget] = useState<TeamMemberView | null>(null)
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<InviteForm>({
    defaultValues: { role: 'MEMBER', businessId: '' },
  })

  const load = async () => {
    setLoading(true)
    try {
      const [m, inv, biz] = await Promise.all([
        services.team.listMembers(),
        services.team.listInvitations(),
        services.businesses.listBusinesses(),
      ])
      setMembers(m)
      setInvitations(inv)
      setBusinesses(biz)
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
      const result = await services.team.inviteMember({
        email: values.email,
        role: values.role,
        businessIds: values.businessId ? [values.businessId] : undefined,
      })
      push({
        title: 'Invitation created',
        description:
          import.meta.env.DEV && result.acceptToken
            ? `${result.message} Dev token: ${result.acceptToken.slice(0, 18)}…`
            : result.message,
        tone: 'info',
      })
      setInviteOpen(false)
      reset({ email: '', role: 'MEMBER', businessId: '' })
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
        description="Invite teammates, assign roles and businesses. Frontend gates are UX only — server authorization is mandatory."
        actions={
          <div className="flex flex-wrap gap-2">
            <Link to="/app/team/accept">
              <Button variant="outline">Accept invite</Button>
            </Link>
            {can('team.invite') ? (
              <Button onClick={() => setInviteOpen(true)}>Invite member</Button>
            ) : null}
          </div>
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
                  <th className="px-4 py-3 font-medium">Businesses</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">Joined</th>
                  <th className="px-4 py-3 font-medium">Last active</th>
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
                          value={member.role === 'SALES_EXECUTIVE' ? 'MEMBER' : member.role}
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
                          {INVITE_ROLES.map((role) => (
                            <option key={role} value={role}>
                              {role}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <Badge tone="brand">{member.role}</Badge>
                      )}
                    </td>
                    <td className="px-4 py-3 text-ink-600">
                      {member.businesses.length
                        ? member.businesses.map((b) => b.name).join(', ')
                        : member.role === 'OWNER' || member.role === 'ADMIN'
                          ? 'All (tenant-wide)'
                          : '—'}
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
                    <td className="px-4 py-3 text-ink-500">
                      {member.user.lastLoginAt
                        ? format(new Date(member.user.lastLoginAt), 'dd MMM yyyy')
                        : '—'}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-2">
                        {can('team.update') && member.role !== 'OWNER' ? (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                              setAssignTarget(member)
                              setAssignBusinessId(businesses[0]?.id ?? '')
                            }}
                          >
                            Assign business
                          </Button>
                        ) : null}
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

      {!loading && invitations.length > 0 ? (
        <Card className="mt-4">
          <CardBody>
            <h2 className="mb-3 font-semibold text-ink-900">Pending invitations</h2>
            <ul className="space-y-2 text-sm">
              {invitations.map((inv) => (
                <li
                  key={inv.id}
                  className="flex flex-wrap items-center justify-between gap-2 border-b border-ink-50 py-2"
                >
                  <span>
                    {inv.email} · {inv.role} · {inv.status}
                  </span>
                  {can('team.invite') &&
                  (inv.status === 'pending' || inv.status === 'expired') ? (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        void (async () => {
                          try {
                            const res = await services.team.resendInvitation(inv.id)
                            push({
                              title: 'Invitation resent',
                              description: import.meta.env.DEV
                                ? `Dev token: ${res.acceptToken.slice(0, 18)}…`
                                : 'Previous token invalidated.',
                              tone: 'info',
                            })
                            await load()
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
                      Resend
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          </CardBody>
        </Card>
      ) : null}

      <Card className="mt-4">
        <CardBody className="text-sm text-ink-600">
          <p className="font-medium text-ink-900">Role guide</p>
          <ul className="mt-2 space-y-1">
            {Object.entries(ROLE_DESCRIPTIONS)
              .filter(([role]) => role !== 'SALES_EXECUTIVE')
              .map(([role, description]) => (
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
              {INVITE_ROLES.map((role) => (
                <option key={role} value={role}>
                  {role}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="invite-biz" className="block text-sm font-medium text-ink-700">
              Assign business (optional)
            </label>
            <select
              id="invite-biz"
              className="h-10 w-full rounded-lg border border-ink-200 px-3 text-sm"
              {...register('businessId')}
            >
              <option value="">None yet</option>
              {businesses.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>
          <p className="text-xs text-ink-500">
            Invitations store a secure token hash only. Default expiry is 7 days.
          </p>
          <Button type="submit" loading={submitting} className="w-full">
            Create invitation
          </Button>
        </form>
      </Modal>

      <Modal
        open={Boolean(assignTarget)}
        title="Assign business"
        onClose={() => setAssignTarget(null)}
      >
        <div className="space-y-4">
          <select
            className="h-10 w-full rounded-lg border border-ink-200 px-3 text-sm"
            value={assignBusinessId}
            onChange={(e) => setAssignBusinessId(e.target.value)}
            aria-label="Business"
          >
            {businesses.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
          <Button
            loading={submitting}
            className="w-full"
            onClick={() => {
              if (!assignTarget || !assignBusinessId) return
              void (async () => {
                setSubmitting(true)
                try {
                  await services.team.assignBusiness({
                    userId: assignTarget.userId,
                    businessId: assignBusinessId,
                    accessLevel: 'EDIT',
                  })
                  push({ title: 'Business assigned', tone: 'success' })
                  setAssignTarget(null)
                  await load()
                } catch (error) {
                  const safe = toUserSafeError(error)
                  push({ title: safe.title, description: safe.message, tone: 'error' })
                } finally {
                  setSubmitting(false)
                }
              })()
            }}
          >
            Assign
          </Button>
        </div>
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
