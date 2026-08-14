import type { VerificationPipelineInput, VerificationPipelineResult, VerificationProvider } from './types'
import type { LeadVerification } from '@/types'
import { VERIFICATION_LAYERS } from '@/types'

/**
 * Mock verification provider — documents pipeline shape only.
 * Does not claim real business authenticity.
 */
export class MockVerificationProvider implements VerificationProvider {
  async runPipeline(input: VerificationPipelineInput): Promise<VerificationPipelineResult> {
    const data = await this.validateData(input.lead)
    const dupes = await this.detectDuplicates(input.lead)
    const now = new Date().toISOString()

    const location: LeadVerification = {
      id: `ver_${crypto.randomUUID()}`,
      leadId: input.lead.id,
      tenantId: input.lead.tenantId,
      layer: VERIFICATION_LAYERS.LOCATION_RELEVANCE,
      status: 'pending',
      score: null,
      summary: 'Location relevance check pending real provider',
      details: { isMock: true },
      provider: 'mock',
      verifiedAt: null,
      createdAt: now,
      updatedAt: now,
    }

    return {
      verifications: [data, dupes, location],
      score: null,
    }
  }

  async validateData(lead: VerificationPipelineInput['lead']): Promise<LeadVerification> {
    const now = new Date().toISOString()
    const missing = [
      !lead.businessName && !lead.companyName ? 'businessName' : null,
      !lead.email && !lead.phone && !lead.website ? 'contact' : null,
    ].filter(Boolean)

    return {
      id: `ver_${crypto.randomUUID()}`,
      leadId: lead.id,
      tenantId: lead.tenantId,
      layer: VERIFICATION_LAYERS.DATA_VALIDATION,
      status: missing.length ? 'partial' : 'pass',
      score: missing.length ? 60 : 90,
      summary: missing.length
        ? `Data validation partial — missing ${missing.join(', ')}`
        : 'Basic data validation passed (mock)',
      details: { missing, isMock: true },
      provider: 'mock',
      verifiedAt: now,
      createdAt: now,
      updatedAt: now,
    }
  }

  async detectDuplicates(lead: VerificationPipelineInput['lead']): Promise<LeadVerification> {
    const now = new Date().toISOString()
    return {
      id: `ver_${crypto.randomUUID()}`,
      leadId: lead.id,
      tenantId: lead.tenantId,
      layer: VERIFICATION_LAYERS.DUPLICATE_DETECTION,
      status: 'pass',
      score: 100,
      summary: 'No duplicates detected in mock dataset',
      details: { isMock: true },
      provider: 'mock',
      verifiedAt: now,
      createdAt: now,
      updatedAt: now,
    }
  }
}
