import { Badge } from '@/components/ui'
import type { CampaignStatus, LeadStatus, LeadVerificationStatus } from '@/types'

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
  discovered: 'brand',
  in_review: 'info',
  verified: 'success',
  unverified: 'warning',
  rejected: 'danger',
  contacted: 'info',
  interested: 'success',
  follow_up: 'warning',
  won: 'success',
  lost: 'danger',
  archived: 'neutral',
}

const verificationTone: Record<
  LeadVerificationStatus,
  'neutral' | 'success' | 'warning' | 'danger' | 'brand' | 'info'
> = {
  pending: 'warning',
  in_progress: 'info',
  verified: 'success',
  partially_verified: 'brand',
  failed: 'danger',
  unavailable: 'neutral',
}

export function CampaignStatusBadge({ status }: { status: CampaignStatus }) {
  return <Badge tone={campaignTone[status]}>{status}</Badge>
}

export function LeadStatusBadge({ status }: { status: LeadStatus }) {
  return <Badge tone={leadTone[status]}>{status.replace('_', ' ')}</Badge>
}

export function VerificationStatusBadge({ status }: { status: LeadVerificationStatus }) {
  return <Badge tone={verificationTone[status]}>{status.replace(/_/g, ' ')}</Badge>
}
