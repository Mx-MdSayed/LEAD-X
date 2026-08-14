import type {
  Campaign,
  CampaignTargeting,
  EvidenceStatus,
  Lead,
  LeadDuplicate,
  LeadSourceRecord,
  LocationMatchResult,
  VerificationCheckType,
} from '@/types'
import { leadNormalizationService } from '@/services/leads/leadNormalizationService'
import { verificationAdminConfig } from '@/config/verification'

export interface CheckOutcome {
  checkType: VerificationCheckType
  status: EvidenceStatus
  evidence: string
  source: string
  sourceUrl: string | null
  metadata: Record<string, unknown> | null
  /** Contribution toward confidence when PASS (0–weight) */
  weightContribution: number
}

const BUSINESS_TYPE_ALIASES: Record<string, string[]> = {
  wholesaler: ['wholesale', 'wholesale supplier', 'wholesaler', 'supplier'],
  distributor: ['distributor', 'distribution', 'stockist'],
  'super stockist': ['super stockist', 'superstockist'],
  retailer: ['retailer', 'retail'],
  dealer: ['dealer'],
  manufacturer: ['manufacturer', 'factory'],
  'service provider': ['service provider', 'services', 'agency'],
  investor: ['investor', 'investment'],
  buyer: ['buyer', 'purchaser'],
  sme: ['sme', 'small and medium', 'small business'],
}

const INDUSTRY_ALIASES: Record<string, string[]> = {
  cosmetics: ['cosmetics', 'beauty', 'personal care', 'skincare'],
  fmcg: ['fmcg', 'consumer goods', 'fast moving'],
  'real estate': ['real estate', 'property', 'realty'],
  'it / software': ['it', 'software', 'website', 'web development', 'saas'],
  healthcare: ['healthcare', 'hospital', 'diagnostic', 'pharma'],
  education: ['education', 'training', 'bootcamp'],
}

function normalizeKey(value: string | null | undefined): string {
  return (value ?? '').toLowerCase().replace(/[^a-z0-9\s/]/g, ' ').replace(/\s+/g, ' ').trim()
}

export function checkBusinessIdentity(lead: Lead): CheckOutcome {
  const name = lead.businessName || lead.companyName
  if (!name?.trim()) {
    return {
      checkType: 'business_identity',
      status: 'fail',
      evidence: 'Business name is missing.',
      source: 'lead_record',
      sourceUrl: null,
      metadata: null,
      weightContribution: 0,
    }
  }
  const hasCategory = Boolean(lead.industry || lead.businessType)
  const hasLocation = Boolean(lead.city || lead.state || lead.country)
  if (!hasCategory && !hasLocation) {
    return {
      checkType: 'business_identity',
      status: 'unknown',
      evidence: 'Business name present but category and location are missing — insufficient identity evidence.',
      source: 'lead_record',
      sourceUrl: null,
      metadata: { name },
      weightContribution: 0,
    }
  }
  if (hasCategory && hasLocation) {
    return {
      checkType: 'business_identity',
      status: 'pass',
      evidence: 'Business name, category, and location are present and internally consistent.',
      source: 'lead_record',
      sourceUrl: null,
      metadata: { name, industry: lead.industry, businessType: lead.businessType },
      weightContribution: 20,
    }
  }
  return {
    checkType: 'business_identity',
    status: 'pass',
    evidence: 'Business name with partial category/location signals.',
    source: 'lead_record',
    sourceUrl: null,
    metadata: { name, hasCategory, hasLocation },
    weightContribution: 12,
  }
}

export function checkWebsite(lead: Lead): CheckOutcome {
  if (!lead.website) {
    return {
      checkType: 'website',
      status: 'not_checked',
      evidence: 'No website provided — not treated as failure.',
      source: 'lead_record',
      sourceUrl: null,
      metadata: null,
      weightContribution: 0,
    }
  }
  const normalized = leadNormalizationService.extractDomain(lead.website)
  if (!normalized) {
    return {
      checkType: 'website',
      status: 'fail',
      evidence: 'Website URL/domain format is invalid.',
      source: 'lead_record',
      sourceUrl: lead.website,
      metadata: null,
      weightContribution: 0,
    }
  }
  // Reachability is not performed client-side against live sites in this foundation.
  return {
    checkType: 'website',
    status: 'pass',
    evidence: `Website domain format is valid (${normalized}). Reachability not independently confirmed.`,
    source: 'format_check',
    sourceUrl: lead.website,
    metadata: { domain: normalized, reachability: 'not_checked' },
    weightContribution: 8,
  }
}

export function checkEmail(lead: Lead): CheckOutcome {
  if (!lead.email) {
    return {
      checkType: 'email',
      status: 'not_checked',
      evidence: 'No email provided — not treated as failure.',
      source: 'lead_record',
      sourceUrl: null,
      metadata: null,
      weightContribution: 0,
    }
  }
  const email = lead.email.trim().toLowerCase()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return {
      checkType: 'email',
      status: 'fail',
      evidence: 'Email syntax is invalid.',
      source: 'format_check',
      sourceUrl: null,
      metadata: null,
      weightContribution: 0,
    }
  }
  const domain = email.split('@')[1] ?? ''
  const disposable = verificationAdminConfig.disposableEmailDomains.some(
    (d) => domain === d || domain.endsWith(`.${d}`),
  )
  if (disposable) {
    return {
      checkType: 'email',
      status: 'unknown',
      evidence: 'Email uses a disposable/test domain — ownership not asserted.',
      source: 'format_check',
      sourceUrl: null,
      metadata: { domain, disposable: true },
      weightContribution: 0,
    }
  }
  return {
    checkType: 'email',
    status: 'pass',
    evidence: 'Email syntax and domain format are valid. Ownership is not independently verified.',
    source: 'format_check',
    sourceUrl: null,
    metadata: { domain },
    weightContribution: 5,
  }
}

export function checkPhone(lead: Lead): CheckOutcome {
  if (!lead.phone) {
    return {
      checkType: 'phone',
      status: 'not_checked',
      evidence: 'No phone provided — not treated as failure.',
      source: 'lead_record',
      sourceUrl: null,
      metadata: null,
      weightContribution: 0,
    }
  }
  const digits = lead.phone.replace(/\D/g, '')
  if (digits.length < 7 || digits.length > 15) {
    return {
      checkType: 'phone',
      status: 'fail',
      evidence: 'Phone number length is not plausible.',
      source: 'format_check',
      sourceUrl: null,
      metadata: { digitCount: digits.length },
      weightContribution: 0,
    }
  }
  return {
    checkType: 'phone',
    status: 'pass',
    evidence: 'Phone format is plausible. Ownership is not independently verified. No calls/SMS were made.',
    source: 'format_check',
    sourceUrl: null,
    metadata: { digitCount: digits.length },
    weightContribution: 5,
  }
}

export function checkLocation(lead: Lead, targeting: CampaignTargeting): CheckOutcome {
  const leadPlaces = [lead.city, lead.state, lead.country].filter(Boolean).map((p) => p!.toLowerCase())
  const targets = targeting.locations.map((l) => l.toLowerCase())
  if (!leadPlaces.length || !targets.length) {
    return {
      checkType: 'location',
      status: 'unknown',
      evidence: 'Insufficient location data to compare against campaign targeting.',
      source: 'campaign_targeting',
      sourceUrl: null,
      metadata: { result: 'unknown' satisfies LocationMatchResult },
      weightContribution: 0,
    }
  }

  const countryMatch =
    lead.country &&
    (targeting.countries.some((c) => c.toLowerCase() === lead.country!.toLowerCase()) ||
      targets.some((t) => t === lead.country!.toLowerCase()))
  const stateMatch =
    lead.state &&
    (targeting.states.some((s) => s.toLowerCase() === lead.state!.toLowerCase()) ||
      targets.some((t) => lead.state!.toLowerCase().includes(t) || t.includes(lead.state!.toLowerCase())))
  const cityMatch =
    lead.city &&
    (targeting.cities.some((c) => c.toLowerCase() === lead.city!.toLowerCase()) ||
      targets.some((t) => lead.city!.toLowerCase().includes(t) || t.includes(lead.city!.toLowerCase())))

  let result: LocationMatchResult = 'no_match'
  if (cityMatch || stateMatch) result = 'match'
  else if (countryMatch) result = 'partial_match'
  else if (targets.some((t) => leadPlaces.some((p) => p.includes(t) || t.includes(p)))) {
    result = 'partial_match'
  }

  if (result === 'match') {
    return {
      checkType: 'location',
      status: 'pass',
      evidence: 'Lead location matches campaign target geography.',
      source: 'campaign_targeting',
      sourceUrl: null,
      metadata: { result, leadPlaces, targets },
      weightContribution: 15,
    }
  }
  if (result === 'partial_match') {
    return {
      checkType: 'location',
      status: 'pass',
      evidence: 'Partial location match against campaign targeting.',
      source: 'campaign_targeting',
      sourceUrl: null,
      metadata: { result, leadPlaces, targets },
      weightContribution: 8,
    }
  }
  return {
    checkType: 'location',
    status: 'fail',
    evidence: 'Lead location does not match campaign target geography.',
    source: 'campaign_targeting',
    sourceUrl: null,
    metadata: { result, leadPlaces, targets },
    weightContribution: 0,
  }
}

function matchesAlias(value: string, aliases: Record<string, string[]>): string | null {
  const key = normalizeKey(value)
  for (const [canonical, list] of Object.entries(aliases)) {
    if (list.some((a) => key.includes(a) || a.includes(key))) return canonical
  }
  return null
}

export function checkIndustry(lead: Lead, targeting: CampaignTargeting): CheckOutcome {
  const leadIndustry = normalizeKey(lead.industry)
  const targets = targeting.targetIndustries.map(normalizeKey).filter(Boolean)
  if (!leadIndustry || !targets.length) {
    return {
      checkType: 'industry',
      status: 'unknown',
      evidence: 'Insufficient industry data for campaign relevance comparison.',
      source: 'campaign_targeting',
      sourceUrl: null,
      metadata: null,
      weightContribution: 0,
    }
  }
  const leadCanon = matchesAlias(leadIndustry, INDUSTRY_ALIASES) ?? leadIndustry
  const strong = targets.some((t) => {
    const tCanon = matchesAlias(t, INDUSTRY_ALIASES) ?? t
    return leadCanon === tCanon || leadIndustry.includes(t) || t.includes(leadIndustry)
  })
  if (strong) {
    return {
      checkType: 'industry',
      status: 'pass',
      evidence: 'Industry/category aligns with campaign targeting.',
      source: 'campaign_targeting',
      sourceUrl: null,
      metadata: { leadIndustry, targets },
      weightContribution: 15,
    }
  }
  return {
    checkType: 'industry',
    status: 'fail',
    evidence: 'Industry does not align with campaign targeting (relevance weak). Business validity is separate.',
    source: 'campaign_targeting',
    sourceUrl: null,
    metadata: { leadIndustry, targets },
    weightContribution: 0,
  }
}

export function checkBusinessType(lead: Lead, targeting: CampaignTargeting): CheckOutcome {
  const leadType = normalizeKey(lead.businessType)
  const targets = [
    ...targeting.targetBusinessTypes.map(normalizeKey),
    ...targeting.targetLeadTypes.map(normalizeKey),
  ].filter(Boolean)
  if (!leadType || !targets.length) {
    return {
      checkType: 'business_type',
      status: 'unknown',
      evidence: 'Insufficient business-type data for comparison.',
      source: 'campaign_targeting',
      sourceUrl: null,
      metadata: null,
      weightContribution: 0,
    }
  }
  const leadCanon = matchesAlias(leadType, BUSINESS_TYPE_ALIASES) ?? leadType
  const match = targets.some((t) => {
    const tCanon = matchesAlias(t, BUSINESS_TYPE_ALIASES) ?? t
    return leadCanon === tCanon || leadType.includes(t) || t.includes(leadType)
  })
  if (match) {
    return {
      checkType: 'business_type',
      status: 'pass',
      evidence: 'Business type aligns with campaign targeting (flexible terminology mapping).',
      source: 'campaign_targeting',
      sourceUrl: null,
      metadata: { leadType, targets },
      weightContribution: 8,
    }
  }
  return {
    checkType: 'business_type',
    status: 'unknown',
    evidence: 'Business-type terminology differs from campaign targets — flagged for review, not auto-failed.',
    source: 'campaign_targeting',
    sourceUrl: null,
    metadata: { leadType, targets },
    weightContribution: 0,
  }
}

export function checkSource(
  lead: Lead,
  sourceRecord: LeadSourceRecord | null,
): CheckOutcome {
  if (!lead.sourceProvider) {
    return {
      checkType: 'source',
      status: 'fail',
      evidence: 'Source provider is missing.',
      source: 'lead_record',
      sourceUrl: null,
      metadata: null,
      weightContribution: 0,
    }
  }
  const hasExternal = Boolean(lead.sourceRecordId || lead.sourceRef || sourceRecord?.externalId)
  if (!hasExternal && !sourceRecord) {
    return {
      checkType: 'source',
      status: 'unknown',
      evidence: `Source provider (${lead.sourceProvider}) present but no source record ID.`,
      source: lead.sourceProvider,
      sourceUrl: lead.sourceUrl,
      metadata: null,
      weightContribution: 4,
    }
  }
  return {
    checkType: 'source',
    status: 'pass',
    evidence: `Source provenance available (${lead.sourceProvider}). Presence alone is not proof of current activity.`,
    source: lead.sourceProvider,
    sourceUrl: lead.sourceUrl ?? sourceRecord?.sourceUrl ?? null,
    metadata: {
      externalId: lead.sourceRecordId ?? lead.sourceRef,
      isMock: lead.isMock,
    },
    weightContribution: 10,
  }
}

export function checkDomainConsistency(lead: Lead): CheckOutcome {
  const websiteDomain = leadNormalizationService.extractDomain(lead.website)
  const emailDomain = lead.email?.includes('@')
    ? lead.email.split('@')[1]?.toLowerCase() ?? null
    : null
  if (!websiteDomain && !emailDomain) {
    return {
      checkType: 'domain',
      status: 'not_checked',
      evidence: 'No website or email domain available for consistency check.',
      source: 'lead_record',
      sourceUrl: null,
      metadata: null,
      weightContribution: 0,
    }
  }
  const nameKey = leadNormalizationService.normalizeNameKey(lead.businessName || lead.companyName)
  const nameTokens = nameKey.split(' ').filter((t) => t.length > 2)
  const domainHay = [websiteDomain, emailDomain].filter(Boolean).join(' ')
  const nameInDomain = nameTokens.some((t) => domainHay.includes(t))
  const domainsMatch =
    websiteDomain && emailDomain
      ? websiteDomain === emailDomain ||
        websiteDomain.endsWith(emailDomain) ||
        emailDomain.endsWith(websiteDomain)
      : true

  if (websiteDomain && emailDomain && !domainsMatch) {
    return {
      checkType: 'domain',
      status: 'unknown',
      evidence: 'Website and email domains differ — flagged for review, not auto-failed.',
      source: 'consistency_check',
      sourceUrl: lead.website,
      metadata: { websiteDomain, emailDomain },
      weightContribution: 0,
    }
  }
  if (domainsMatch && (nameInDomain || !nameTokens.length)) {
    return {
      checkType: 'domain',
      status: 'pass',
      evidence: 'Domain consistency signals are positive (or insufficient name tokens to contradict).',
      source: 'consistency_check',
      sourceUrl: lead.website,
      metadata: { websiteDomain, emailDomain, nameInDomain },
      weightContribution: 10,
    }
  }
  return {
    checkType: 'domain',
    status: 'unknown',
    evidence: 'Domain/name consistency is inconclusive.',
    source: 'consistency_check',
    sourceUrl: lead.website,
    metadata: { websiteDomain, emailDomain },
    weightContribution: 3,
  }
}

export function checkDuplicate(lead: Lead, duplicates: LeadDuplicate[]): CheckOutcome {
  const openExact = duplicates.filter(
    (d) =>
      (d.leadId === lead.id || d.duplicateLeadId === lead.id) &&
      d.matchType === 'exact' &&
      d.status === 'pending',
  )
  if (openExact.length) {
    return {
      checkType: 'duplicate',
      status: 'fail',
      evidence: 'Exact duplicate pending — should not become a separate verified lead.',
      source: 'deduplication',
      sourceUrl: null,
      metadata: { count: openExact.length },
      weightContribution: 0,
    }
  }
  const probable = duplicates.filter(
    (d) =>
      (d.leadId === lead.id || d.duplicateLeadId === lead.id) &&
      d.matchType === 'probable' &&
      d.status === 'pending',
  )
  if (probable.length) {
    return {
      checkType: 'duplicate',
      status: 'unknown',
      evidence: 'Probable duplicate pending review.',
      source: 'deduplication',
      sourceUrl: null,
      metadata: { count: probable.length },
      weightContribution: 3,
    }
  }
  return {
    checkType: 'duplicate',
    status: 'pass',
    evidence: 'No blocking exact duplicates for this lead.',
    source: 'deduplication',
    sourceUrl: null,
    metadata: null,
    weightContribution: 10,
  }
}

export function runAllChecks(input: {
  lead: Lead
  campaign: Campaign
  sourceRecord: LeadSourceRecord | null
  duplicates: LeadDuplicate[]
  checkTypes: VerificationCheckType[]
}): CheckOutcome[] {
  const { lead, campaign, sourceRecord, duplicates, checkTypes } = input
  const outcomes: CheckOutcome[] = []
  for (const type of checkTypes) {
    switch (type) {
      case 'business_identity':
        outcomes.push(checkBusinessIdentity(lead))
        break
      case 'website':
        outcomes.push(checkWebsite(lead))
        break
      case 'email':
        outcomes.push(checkEmail(lead))
        break
      case 'phone':
        outcomes.push(checkPhone(lead))
        break
      case 'location':
        outcomes.push(checkLocation(lead, campaign.targeting))
        break
      case 'industry':
        outcomes.push(checkIndustry(lead, campaign.targeting))
        break
      case 'business_type':
        outcomes.push(checkBusinessType(lead, campaign.targeting))
        break
      case 'source':
        outcomes.push(checkSource(lead, sourceRecord))
        break
      case 'domain':
        outcomes.push(checkDomainConsistency(lead))
        break
      case 'duplicate':
        outcomes.push(checkDuplicate(lead, duplicates))
        break
      default:
        break
    }
  }
  return outcomes
}
