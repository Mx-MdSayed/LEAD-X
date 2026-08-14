import type { Campaign } from '@/types'
import { schedulerAdminConfig } from '@/config/scheduler'

export interface TargetingSuggestion {
  code: string
  message: string
  field?: string
}

/**
 * Rule-based targeting suggestions — never auto-modify the campaign.
 */
export const targetingSuggestionService = {
  suggestForZeroResults(campaign: Campaign): TargetingSuggestion[] {
    const t = campaign.targeting
    const suggestions: TargetingSuggestion[] = []

    if (t.cities.length === 1 && t.states.length === 0) {
      suggestions.push({
        code: 'broaden_location',
        message: 'Consider broadening your location (e.g. add the state/region).',
        field: 'locations',
      })
    }
    if (t.targetBusinessTypes.length <= 1) {
      suggestions.push({
        code: 'add_business_type',
        message: 'Consider adding a related business type.',
        field: 'targetBusinessTypes',
      })
    }
    if (t.includeKeywords.length <= 1) {
      suggestions.push({
        code: 'add_synonym',
        message: 'Consider adding a synonym or alternate keyword.',
        field: 'includeKeywords',
      })
    }
    if (t.excludeKeywords.length > 5) {
      suggestions.push({
        code: 'relax_exclusions',
        message: 'Consider removing a restrictive excluded keyword.',
        field: 'excludeKeywords',
      })
    }
    if (t.products.length === 0 && t.services.length === 0) {
      suggestions.push({
        code: 'expand_category',
        message: 'Consider expanding product/service categories.',
        field: 'products',
      })
    }
    if (!suggestions.length) {
      suggestions.push({
        code: 'review_targeting',
        message:
          'Consider broadening your location, industry, business type or keyword targeting.',
      })
    }
    return suggestions.slice(0, 4)
  },

  zeroResultMessage(consecutiveZeroRuns: number): string | null {
    if (consecutiveZeroRuns < schedulerAdminConfig.zeroResultWarningThreshold) return null
    return 'Consider broadening your location, industry, business type or keyword targeting.'
  },
}
