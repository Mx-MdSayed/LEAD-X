import type { Lead, LeadScore, LeadVerification, VerificationLayer } from '@/types'

export interface VerificationPipelineInput {
  lead: Lead
  layers?: VerificationLayer[]
}

export interface VerificationPipelineResult {
  verifications: LeadVerification[]
  score: LeadScore | null
}

export interface VerificationProvider {
  runPipeline(input: VerificationPipelineInput): Promise<VerificationPipelineResult>
  validateData(lead: Lead): Promise<LeadVerification>
  detectDuplicates(lead: Lead): Promise<LeadVerification>
}
