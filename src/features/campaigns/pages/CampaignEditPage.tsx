import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { PageHeader } from '@/components/common/PageHeader'
import {
  Button,
  Card,
  CardBody,
  ErrorState,
  Input,
  LoadingState,
  Textarea,
  useToast,
} from '@/components/ui'
import { TargetingEditor } from '@/features/campaigns/components/TargetingEditor'
import { useAuth } from '@/hooks/useAuth'
import { services } from '@/services'
import type { Campaign, CampaignTargeting } from '@/types'
import { emptyTargeting } from '@/types/campaign'
import { toUserSafeError } from '@/lib/errors'

export function CampaignEditPage() {
  const { campaignId } = useParams()
  const navigate = useNavigate()
  const { can } = useAuth()
  const { push } = useToast()
  const [loading, setLoading] = useState(true)
  const [notFound, setNotFound] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [requirement, setRequirement] = useState('')
  const [targeting, setTargeting] = useState<CampaignTargeting>(emptyTargeting())

  useEffect(() => {
    void (async () => {
      if (!campaignId) return
      setLoading(true)
      try {
        const campaign = await services.campaigns.getCampaign(campaignId)
        setName(campaign.name)
        setDescription(campaign.description)
        setRequirement(campaign.naturalLanguageRequirement)
        setTargeting(campaign.targeting)
      } catch {
        setNotFound(true)
      } finally {
        setLoading(false)
      }
    })()
  }, [campaignId])

  if (!can('campaign.update')) {
    return (
      <ErrorState
        title="Access denied"
        message="You do not have permission to edit campaigns."
        action={
          <Link to="/app/campaigns" className="text-sm text-brand-700">
            Back
          </Link>
        }
      />
    )
  }

  if (loading) return <LoadingState />
  if (notFound) {
    return (
      <ErrorState
        title="Campaign not found"
        message="This campaign does not exist or is outside your workspace."
        action={
          <Link to="/app/campaigns" className="text-sm text-brand-700">
            Back to campaigns
          </Link>
        }
      />
    )
  }

  const onSubmit = async () => {
    if (!campaignId) return
    setSubmitting(true)
    try {
      const updated: Campaign = await services.campaigns.updateCampaign(campaignId, {
        name,
        description,
        naturalLanguageRequirement: requirement,
        targeting,
        targetingSource: 'manual',
      })
      push({ title: 'Campaign updated', description: updated.name, tone: 'success' })
      navigate(`/app/campaigns/${campaignId}`)
    } catch (error) {
      const safe = toUserSafeError(error)
      push({ title: safe.title, description: safe.message, tone: 'error' })
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div>
      <PageHeader
        title="Edit campaign"
        description="Targeting changes create a new version. Existing leads are never deleted."
      />
      <Card className="max-w-4xl">
        <CardBody className="space-y-4">
          <Input label="Campaign name" value={name} onChange={(e) => setName(e.target.value)} />
          <Textarea
            label="Description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
          <Textarea
            label="Natural language requirement"
            value={requirement}
            onChange={(e) => setRequirement(e.target.value)}
          />
          <TargetingEditor targeting={targeting} onChange={setTargeting} showName={false} />
          <div className="flex gap-2">
            <Button loading={submitting} onClick={() => void onSubmit()}>
              Save changes
            </Button>
            <Link to={`/app/campaigns/${campaignId}`}>
              <Button variant="outline">Cancel</Button>
            </Link>
          </div>
        </CardBody>
      </Card>
    </div>
  )
}
