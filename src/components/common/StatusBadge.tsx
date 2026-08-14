import { Badge } from '@/components/ui'
import type {
  CampaignStatus,
  LeadStatus,
  LeadVerificationStatus,
  QualificationStatus,
  QualityClassification,
} from '@/types'

const campaignTone: Record<CampaignStatus, 'neutral' | 'success' | 'warning' | 'brand'> = {
  draft: 'neutral',
  active: 'success',
  paused: 'warning',
  completed: 'brand',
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
  unverifiable: 'neutral',
  expired: 'warning',
  unavailable: 'neutral',
}

const qualificationTone: Record<
  QualificationStatus,
  'neutral' | 'success' | 'warning' | 'danger' | 'brand' | 'info'
> = {
  qualified: 'success',
  partially_qualified: 'brand',
  unqualified: 'danger',
  insufficient_data: 'warning',
  requires_review: 'info',
}

const qualityTone: Record<
  QualityClassification,
  'neutral' | 'success' | 'warning' | 'danger' | 'brand' | 'info'
> = {
  excellent: 'success',
  high: 'brand',
  medium: 'info',
  low: 'warning',
  very_low: 'danger',
  not_scored: 'neutral',
}

export function CampaignStatusBadge({ status }: { status: CampaignStatus }) {
  return <Badge tone={campaignTone[status]}>{status}</Badge>
}

export function LeadStatusBadge({ status }: { status: LeadStatus }) {
  return <Badge tone={leadTone[status]}>{status.replace('_', ' ')}</Badge>
}

export function VerificationStatusBadge({ status }: { status: LeadVerificationStatus }) {
  const label =
    status === 'unavailable'
      ? 'unverifiable'
      : status === 'partially_verified'
        ? 'partially verified'
        : status.replace(/_/g, ' ')
  return <Badge tone={verificationTone[status] ?? 'neutral'}>{label}</Badge>
}

export function QualificationStatusBadge({
  status,
}: {
  status: QualificationStatus | null | undefined
}) {
  if (!status) return <Badge tone="neutral">Not scored</Badge>
  return <Badge tone={qualificationTone[status]}>{status.replace(/_/g, ' ')}</Badge>
}

export function QualityClassificationBadge({
  classification,
  score,
}: {
  classification: QualityClassification | null | undefined
  score?: number | null
}) {
  const value = classification ?? 'not_scored'
  const label = value.replace(/_/g, ' ')
  return (
    <Badge tone={qualityTone[value]}>
      {score != null ? `${score} — ${label}` : label}
    </Badge>
  )
}
