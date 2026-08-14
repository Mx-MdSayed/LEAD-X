/**
 * Configurable credit costs for billable operations.
 * Do NOT hard-code costs inside business logic.
 */

export type CreditCostFeature =
  | 'lead_discovery'
  | 'lead_verification'
  | 'ai_qualification'
  | 'export'
  | 'advanced_search'

export const creditCosts: Record<CreditCostFeature, number> = {
  lead_discovery: 5,
  lead_verification: 1,
  ai_qualification: 1,
  export: 2,
  advanced_search: 1,
}

export const billingAdminConfig = {
  currency: 'INR' as const,
  gracePeriodDays: 3,
  defaultTrialDays: 30,
  allowNegativeBalance: false,
  /** Mock provider only in non-production */
  allowMockPayments: true,
  /** Discount codes disabled in V1 unless explicitly enabled */
  discountsEnabled: false,
  /** Default tax rate foundation — null means tax not applied */
  defaultTaxRate: null as number | null,
  trialReminderDays: [7, 3, 1] as const,
  invoiceNumberPrefix: 'LX',
} as const

export function getCreditCost(feature: CreditCostFeature): number {
  return creditCosts[feature]
}
