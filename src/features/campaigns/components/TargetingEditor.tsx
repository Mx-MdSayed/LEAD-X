import type { CampaignAnalysis, CampaignTargeting } from '@/types'
import { TagInput } from '@/components/ui'
import { Input, Textarea } from '@/components/ui'

export function TargetingEditor({
  targeting,
  onChange,
  analysisSummary,
  campaignName,
  onCampaignNameChange,
  showName = true,
}: {
  targeting: CampaignTargeting
  onChange: (next: CampaignTargeting) => void
  analysisSummary?: string
  campaignName?: string
  onCampaignNameChange?: (name: string) => void
  showName?: boolean
}) {
  const patch = (partial: Partial<CampaignTargeting>) =>
    onChange({ ...targeting, ...partial })

  return (
    <div className="space-y-4">
      {analysisSummary ? (
        <p className="rounded-lg bg-brand-50 px-3 py-2 text-sm text-brand-900">
          {analysisSummary}
          <span className="mt-1 block text-xs text-brand-800/80">
            Development AI analysis — review and edit before activating.
          </span>
        </p>
      ) : null}

      {showName && onCampaignNameChange ? (
        <Input
          label="Campaign name"
          value={campaignName ?? ''}
          onChange={(e) => onCampaignNameChange(e.target.value)}
        />
      ) : null}

      <TagInput
        label="Lead types"
        values={targeting.targetLeadTypes}
        onChange={(targetLeadTypes) => patch({ targetLeadTypes })}
        hint="Buyer, Distributor, Super Stockist, Retailer…"
      />
      <TagInput
        label="Industries"
        values={targeting.targetIndustries}
        onChange={(targetIndustries) => patch({ targetIndustries })}
      />
      <TagInput
        label="Business types"
        values={targeting.targetBusinessTypes}
        onChange={(targetBusinessTypes) => patch({ targetBusinessTypes })}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <TagInput
          label="Countries"
          values={targeting.countries}
          onChange={(countries) =>
            patch({
              countries,
              locations: uniqueLoc(countries, targeting.states, targeting.cities),
            })
          }
        />
        <TagInput
          label="States"
          values={targeting.states}
          onChange={(states) =>
            patch({
              states,
              locations: uniqueLoc(targeting.countries, states, targeting.cities),
            })
          }
        />
        <TagInput
          label="Cities / regions"
          values={targeting.cities}
          onChange={(cities) =>
            patch({
              cities,
              locations: uniqueLoc(targeting.countries, targeting.states, cities),
            })
          }
        />
        <TagInput
          label="Locations (combined)"
          values={targeting.locations}
          onChange={(locations) => patch({ locations })}
        />
      </div>
      <TagInput
        label="Products"
        values={targeting.products}
        onChange={(products) => patch({ products })}
      />
      <TagInput
        label="Services"
        values={targeting.services}
        onChange={(services) => patch({ services })}
      />
      <TagInput
        label="Include keywords"
        values={targeting.includeKeywords}
        onChange={(includeKeywords) => patch({ includeKeywords })}
      />
      <TagInput
        label="Exclude keywords"
        values={targeting.excludeKeywords}
        onChange={(excludeKeywords) => patch({ excludeKeywords })}
      />
      <Textarea
        label="Ideal customer profile"
        value={targeting.idealCustomerProfile}
        onChange={(e) => patch({ idealCustomerProfile: e.target.value })}
      />
      <TagInput
        label="Qualification criteria"
        values={targeting.qualificationCriteria}
        onChange={(qualificationCriteria) => patch({ qualificationCriteria })}
      />
      <TagInput
        label="Exclusion criteria"
        values={targeting.exclusionCriteria}
        onChange={(exclusionCriteria) => patch({ exclusionCriteria })}
      />
    </div>
  )
}

/** Reset helper — callers pass a baseline snapshot to restore. */
export function resetTargetingFrom(
  baseline: CampaignTargeting,
  onChange: (next: CampaignTargeting) => void,
) {
  onChange(structuredClone(baseline))
}

export function analysisToEditable(
  analysis: CampaignAnalysis,
): { name: string; targeting: CampaignTargeting } {
  return {
    name: analysis.suggestedCampaignName,
    targeting: {
      targetIndustries: [...analysis.targetIndustry],
      targetBusinessTypes: [...analysis.targetBusinessTypes],
      targetLeadTypes: [...analysis.targetLeadTypes],
      products: [...analysis.products],
      services: [...analysis.services],
      countries: [...analysis.countries],
      states: [...analysis.states],
      cities: [...analysis.cities],
      locations: [...analysis.locations],
      includeKeywords: [...analysis.includeKeywords],
      excludeKeywords: [...analysis.excludeKeywords],
      idealCustomerProfile: analysis.idealCustomerProfile,
      qualificationCriteria: [...analysis.qualificationCriteria],
      exclusionCriteria: [...analysis.exclusionCriteria],
      dailyLeadPreference: 'standard',
      customDailyLeadPreference: null,
      autoDiscoveryEnabled: true,
      discoveryFrequency: 'manual',
    },
  }
}

function uniqueLoc(countries: string[], states: string[], cities: string[]): string[] {
  return [...new Set([...states, ...cities, ...countries].filter(Boolean))]
}
