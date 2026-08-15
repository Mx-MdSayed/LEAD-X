import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { PageHeader } from '@/components/common/PageHeader'
import { Button, Card, CardBody, Input, useToast } from '@/components/ui'
import { services } from '@/services'
import { toUserSafeError } from '@/lib/errors'
import { useAuth } from '@/hooks/useAuth'

/**
 * Accept team invitation — token never stored; only verified by hash server-side.
 */
export function AcceptInvitePage() {
  const [params] = useSearchParams()
  const { session, refreshSession } = useAuth()
  const { push } = useToast()
  const [token, setToken] = useState(params.get('token') ?? '')
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    const t = params.get('token')
    if (t) setToken(t)
  }, [params])

  return (
    <div>
      <PageHeader
        title="Accept invitation"
        description="Sign in with the invited email, then paste or open your invitation link."
      />
      <Card className="max-w-lg">
        <CardBody className="space-y-4">
          {!session ? (
            <p className="text-sm text-ink-600">Please sign in before accepting an invitation.</p>
          ) : (
            <>
              <Input
                label="Invitation token"
                value={token}
                onChange={(e) => setToken(e.target.value)}
                hint="Raw token is verified server-side; only a hash is stored."
              />
              <Button
                loading={submitting}
                onClick={() => {
                  void (async () => {
                    setSubmitting(true)
                    try {
                      await services.team.acceptInvitation(token.trim())
                      await refreshSession()
                      push({ title: 'Invitation accepted', tone: 'success' })
                    } catch (error) {
                      const safe = toUserSafeError(error)
                      push({ title: safe.title, description: safe.message, tone: 'error' })
                    } finally {
                      setSubmitting(false)
                    }
                  })()
                }}
              >
                Accept invitation
              </Button>
            </>
          )}
        </CardBody>
      </Card>
    </div>
  )
}
