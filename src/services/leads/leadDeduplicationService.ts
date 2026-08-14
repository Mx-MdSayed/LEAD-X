import type { DuplicateMatchType, Lead, RawLeadRecord } from '@/types'
import { leadNormalizationService } from './leadNormalizationService'

export type DedupCandidate = Pick<
  Lead,
  | 'id'
  | 'businessName'
  | 'companyName'
  | 'email'
  | 'phone'
  | 'website'
  | 'city'
  | 'state'
  | 'sourceRecordId'
  | 'sourceRef'
>

export interface DedupMatch {
  existingLeadId: string
  matchType: DuplicateMatchType
  confidence: number
  signals: string[]
}

/**
 * Tenant-scoped weighted duplicate detection.
 * Does not auto-merge probable/possible matches.
 */
export const leadDeduplicationService = {
  findMatch(raw: RawLeadRecord, existing: DedupCandidate[]): DedupMatch | null {
    let best: DedupMatch | null = null

    for (const candidate of existing) {
      const match = scorePair(raw, candidate)
      if (!match) continue
      if (!best || match.confidence > best.confidence) best = match
    }

    return best
  },
}

function scorePair(raw: RawLeadRecord, candidate: DedupCandidate): DedupMatch | null {
  const signals: string[] = []
  let score = 0

  const ext = candidate.sourceRecordId ?? candidate.sourceRef ?? null
  if (ext && raw.externalId && ext === raw.externalId) {
    signals.push('external_id')
    score += 100
  }

  const rawDomain = leadNormalizationService.extractDomain(raw.website)
  const candDomain = leadNormalizationService.extractDomain(candidate.website)
  if (rawDomain && candDomain && rawDomain === candDomain) {
    signals.push('website_domain')
    score += 45
  }

  const rawPhone = leadNormalizationService.normalizePhoneKey(raw.phone)
  const candPhone = leadNormalizationService.normalizePhoneKey(candidate.phone)
  if (rawPhone && candPhone && rawPhone === candPhone) {
    signals.push('phone')
    score += 40
  }

  const rawEmail = leadNormalizationService.normalizeEmailKey(raw.email)
  const candEmail = leadNormalizationService.normalizeEmailKey(candidate.email)
  if (rawEmail && candEmail && rawEmail === candEmail) {
    signals.push('email')
    score += 40
  }

  const rawName = leadNormalizationService.normalizeNameKey(raw.businessName)
  const candName = leadNormalizationService.normalizeNameKey(
    candidate.businessName || candidate.companyName,
  )
  const nameEqual = Boolean(rawName && candName && rawName === candName)
  if (nameEqual) {
    signals.push('business_name')
    score += 20
    const locClose =
      (raw.city && candidate.city && raw.city.toLowerCase() === candidate.city.toLowerCase()) ||
      (raw.state && candidate.state && raw.state.toLowerCase() === candidate.state.toLowerCase())
    if (locClose) {
      signals.push('name_plus_location')
      score += 25
    }
    if (rawDomain && candDomain && rawDomain === candDomain) {
      signals.push('name_plus_website')
      score += 20
    }
  }

  if (score >= 90 || signals.includes('external_id')) {
    return {
      existingLeadId: candidate.id,
      matchType: 'exact',
      confidence: Math.min(score, 100),
      signals,
    }
  }
  if (score >= 55) {
    return {
      existingLeadId: candidate.id,
      matchType: 'probable',
      confidence: score,
      signals,
    }
  }
  if (score >= 35 && nameEqual) {
    return {
      existingLeadId: candidate.id,
      matchType: 'possible',
      confidence: score,
      signals,
    }
  }
  return null
}
