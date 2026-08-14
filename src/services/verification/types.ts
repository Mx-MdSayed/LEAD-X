import type {
  Campaign,
  Lead,
  LeadDuplicate,
  LeadSourceRecord,
  LeadVerificationEvidence,
  VerificationCheckType,
  VerificationEvaluation,
  VerificationProfileId,
} from '@/types'
import type { CheckOutcome } from './checks'

export interface VerifyWebsiteInput {
  url: string | null
  businessName?: string | null
}

export interface VerifyDomainInput {
  website: string | null
  email: string | null
  businessName: string
}

export interface VerifyBusinessInput {
  lead: Lead
  campaign: Campaign
}

export interface VerifyLocationInput {
  lead: Lead
  campaign: Campaign
}

export interface ProviderCheckResult {
  status: 'pass' | 'fail' | 'unknown' | 'unavailable' | 'not_checked'
  evidence: string
  source: string
  sourceUrl: string | null
  metadata: Record<string, unknown> | null
}

/**
 * Verification provider abstraction — no hard-coded paid vendors.
 */
export interface VerificationProvider {
  readonly name: string
  verifyWebsite(input: VerifyWebsiteInput): Promise<ProviderCheckResult>
  verifyDomain(input: VerifyDomainInput): Promise<ProviderCheckResult>
  verifyBusiness(input: VerifyBusinessInput): Promise<ProviderCheckResult>
  verifyLocation(input: VerifyLocationInput): Promise<ProviderCheckResult>
  /** Optional full check orchestration for mock scenarios */
  collectEvidence?(input: {
    lead: Lead
    campaign: Campaign
    sourceRecord: LeadSourceRecord | null
    duplicates: LeadDuplicate[]
    checkTypes: VerificationCheckType[]
  }): Promise<CheckOutcome[]>
}

export interface RuleEngineInput {
  lead: Lead
  campaign: Campaign
  outcomes: CheckOutcome[]
  profileId: VerificationProfileId
  jobId: string
  providerUnavailable?: boolean
}

export type { VerificationEvaluation, LeadVerificationEvidence }
