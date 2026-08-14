import type {
  VerificationProvider,
  VerifyBusinessInput,
  VerifyDomainInput,
  VerifyLocationInput,
  VerifyWebsiteInput,
  ProviderCheckResult,
} from './types'
import type { CheckOutcome } from './checks'
import { runAllChecks } from './checks'
import { leadNormalizationService } from '@/services/leads/leadNormalizationService'
import type { Lead, Campaign, LeadDuplicate, LeadSourceRecord, VerificationCheckType } from '@/types'

/**
 * Development-only mock verification provider.
 * Scenario hints via lead.sourceRef / businessName patterns:
 * - contains "unavailable" → provider unavailable
 * - contains "contradict" / "fail" → strong fail signals
 * - sparse contact + no website → partial
 * - otherwise → strong evidence path
 */
export class MockVerificationProvider implements VerificationProvider {
  readonly name = 'MOCK_VERIFICATION_PROVIDER'

  async verifyWebsite(input: VerifyWebsiteInput): Promise<ProviderCheckResult> {
    if (!input.url) {
      return {
        status: 'not_checked',
        evidence: 'No website to verify.',
        source: this.name,
        sourceUrl: null,
        metadata: { isMock: true },
      }
    }
    const domain = leadNormalizationService.extractDomain(input.url)
    if (!domain) {
      return {
        status: 'fail',
        evidence: 'Invalid website format.',
        source: this.name,
        sourceUrl: input.url,
        metadata: { isMock: true },
      }
    }
    return {
      status: 'pass',
      evidence: `Mock website format check passed for ${domain}.`,
      source: this.name,
      sourceUrl: input.url,
      metadata: { isMock: true, domain },
    }
  }

  async verifyDomain(input: VerifyDomainInput): Promise<ProviderCheckResult> {
    const websiteDomain = leadNormalizationService.extractDomain(input.website)
    const emailDomain = input.email?.includes('@')
      ? input.email.split('@')[1]?.toLowerCase() ?? null
      : null
    if (!websiteDomain && !emailDomain) {
      return {
        status: 'not_checked',
        evidence: 'No domains available.',
        source: this.name,
        sourceUrl: null,
        metadata: { isMock: true },
      }
    }
    return {
      status: 'pass',
      evidence: 'Mock domain consistency check completed.',
      source: this.name,
      sourceUrl: input.website,
      metadata: { isMock: true, websiteDomain, emailDomain },
    }
  }

  async verifyBusiness(input: VerifyBusinessInput): Promise<ProviderCheckResult> {
    const name = input.lead.businessName || input.lead.companyName
    if (!name) {
      return {
        status: 'fail',
        evidence: 'Business name missing.',
        source: this.name,
        sourceUrl: null,
        metadata: { isMock: true },
      }
    }
    return {
      status: 'pass',
      evidence: 'Mock business identity signals collected from lead record.',
      source: this.name,
      sourceUrl: null,
      metadata: { isMock: true },
    }
  }

  async verifyLocation(input: VerifyLocationInput): Promise<ProviderCheckResult> {
    const hasLeadLoc = Boolean(input.lead.city || input.lead.state || input.lead.country)
    if (!hasLeadLoc) {
      return {
        status: 'unknown',
        evidence: 'Lead location missing.',
        source: this.name,
        sourceUrl: null,
        metadata: { isMock: true },
      }
    }
    return {
      status: 'pass',
      evidence: 'Mock location comparison against campaign targeting.',
      source: this.name,
      sourceUrl: null,
      metadata: { isMock: true },
    }
  }

  async collectEvidence(input: {
    lead: Lead
    campaign: Campaign
    sourceRecord: LeadSourceRecord | null
    duplicates: LeadDuplicate[]
    checkTypes: VerificationCheckType[]
  }): Promise<CheckOutcome[]> {
    const hint = `${input.lead.businessName} ${input.lead.sourceRef ?? ''} ${input.lead.sourceRecordId ?? ''}`.toLowerCase()

    if (hint.includes('unavailable') || hint.includes('provider_down')) {
      throw new ProviderUnavailableError('Mock verification provider unavailable')
    }

    let outcomes = runAllChecks(input)

    if (hint.includes('contradict') || hint.includes('force_fail')) {
      outcomes = outcomes.map((o) =>
        o.checkType === 'business_identity' || o.checkType === 'industry'
          ? {
              ...o,
              status: 'fail' as const,
              evidence: 'Mock contradictory evidence injected for development testing.',
              weightContribution: 0,
              metadata: { ...(o.metadata ?? {}), forcedFail: true, isMock: true },
            }
          : o,
      )
    }

    return outcomes.map((o) => ({
      ...o,
      metadata: { ...(o.metadata ?? {}), isMock: true, provider: this.name },
      source: o.source === 'lead_record' || o.source === 'format_check' || o.source === 'campaign_targeting' || o.source === 'consistency_check' || o.source === 'deduplication'
        ? o.source
        : this.name,
    }))
  }
}

export class ProviderUnavailableError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ProviderUnavailableError'
  }
}
