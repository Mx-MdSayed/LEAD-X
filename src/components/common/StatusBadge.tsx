import { Badge } from '@/components/ui'
import type { CampaignStatus, LeadStatus } from '@/types'

const campaignTone: Record<CampaignStatus, 'neutral' | 'success' | 'warning' | 'brand'> = {
  draft: 'neutral',
  active: 'success',
  paused: 'warning',
  archived: 'neutral',
}

const leadTone: Record<
  LeadStatus,
  'neutral' | 'success' | 'warning' | 'danger' | 'brand' | 'info'
> = {
  new: 'brand',
  verified: 'success',
  contacted: 'info',
  interested: 'success',
  follow_up: 'warning',
  negotiation: 'info',
  won: 'success',
  lost: 'danger',
  rejected: 'danger',
  archived: 'neutral',
}

export function CampaignStatusBadge({ status }: { status: CampaignStatus }) {
  return <Badge tone={campaignTone[status]}>{status}</Badge>
}

export function LeadStatusBadge({ status }: { status: LeadStatus }) {
  return <Badge tone={leadTone[status]}>{status.replace('_', ' ')}</Badge>
}
