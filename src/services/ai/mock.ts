import type {
  AIProvider,
  AnalyzeRequirementInput,
  IdealCustomerProfileResult,
  LeadClassificationResult,
  LeadScoringResult,
  QualificationCriteriaResult,
  RefineCampaignInput,
} from './types'
import type { CampaignAnalysis } from '@/types'
import { emptyTargeting } from '@/types/campaign'

function delay(ms = 450): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function titleCase(value: string): string {
  return value.replace(/\b\w/g, (c) => c.toUpperCase())
}

function unique(values: string[]): string[] {
  return [...new Set(values.map((v) => v.trim()).filter(Boolean))]
}

/**
 * Development-only Mock AI provider.
 * Recognizes common LeadX examples and builds structured CampaignAnalysis.
 * Does NOT invent confidence scores. Does NOT fabricate production leads.
 */
export class MockAIProvider implements AIProvider {
  async analyzeCampaignRequirement(
    input: AnalyzeRequirementInput,
  ): Promise<CampaignAnalysis> {
    await delay()
    const requirement = input.naturalLanguageRequirement.trim()
    const lower = requirement.toLowerCase()
    const biz = input.businessProfile

    const leadTypes = detectLeadTypes(lower)
    const businessTypes = detectBusinessTypes(lower, leadTypes)
    const industries = detectIndustries(lower, biz.industry)
    const geo = detectGeography(lower, biz)
    const products = detectProducts(lower, biz.products)
    const services = detectServices(lower, biz.services)

    const primaryLead = leadTypes[0] ?? 'Business Client'
    const primaryIndustry = industries[0] ?? biz.industry
    const primaryLocation =
      geo.states[0] ?? geo.cities[0] ?? geo.countries[0] ?? 'Target geography'

    const includeKeywords = buildIncludeKeywords({
      leadTypes,
      industries,
      products,
      services,
      locations: [...geo.states, ...geo.cities],
    })

    const excludeKeywords = [
      'job',
      'employment',
      'internship',
      'training',
      'course',
      'student',
    ]

    const suggestedCampaignName = [
      primaryLocation,
      primaryIndustry,
      primaryLead === 'Other' ? 'Leads' : `${primaryLead}s`,
    ]
      .map(titleCase)
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim()

    const idealCustomerProfile = `Ideal leads are active ${leadTypes.join(' / ').toLowerCase() || 'business prospects'} operating in the ${industries.join(' / ').toLowerCase() || biz.industry.toLowerCase()} sector${
      geo.locations.length ? ` in ${geo.locations.join(', ')}` : ''
    }, with a business presence relevant to ${
      products[0] ?? services[0] ?? biz.name
    }.`

    return {
      campaignSummary: `Looking for ${leadTypes.join(', ') || 'relevant prospects'} in ${
        industries.join(', ') || biz.industry
      } across ${geo.locations.join(', ') || 'specified locations'}.`,
      suggestedCampaignName,
      targetIndustry: industries,
      targetBusinessTypes: businessTypes,
      targetLeadTypes: leadTypes,
      products,
      services,
      countries: geo.countries,
      states: geo.states,
      cities: geo.cities,
      locations: geo.locations,
      includeKeywords,
      excludeKeywords,
      idealCustomerProfile,
      qualificationCriteria: [
        'Relevant industry or category match',
        'Located in target geography',
        'Appears to be an active business',
        products.length || services.length
          ? 'Relevant product/service category'
          : 'Relevant business activity',
      ],
      exclusionCriteria: [
        'Job seekers and employment listings',
        'Students and training-only profiles',
        'Businesses clearly outside the target industry',
      ],
      // Mock provider does not invent a real confidence metric
      confidence: null,
    }
  }

  async refineCampaign(input: RefineCampaignInput): Promise<CampaignAnalysis> {
    await delay()
    const base = await this.analyzeCampaignRequirement({
      businessProfile: input.businessProfile,
      naturalLanguageRequirement: [
        input.naturalLanguageRequirement,
        input.feedback ? `Additional guidance: ${input.feedback}` : '',
      ]
        .filter(Boolean)
        .join('\n'),
    })
    return {
      ...base,
      campaignSummary: `${base.campaignSummary} (refined)`,
      suggestedCampaignName: base.suggestedCampaignName,
    }
  }

  async generateICP(input: {
    requirement: string
    businessContext?: string
  }): Promise<IdealCustomerProfileResult> {
    await delay(200)
    return {
      profile: `Ideal prospect for: ${input.requirement.slice(0, 120)}`,
      traits: [
        'Operates in target geography',
        'Matches requested business role',
        'Shows reachable business presence',
      ],
    }
  }

  async generateQualificationCriteria(): Promise<QualificationCriteriaResult> {
    await delay(200)
    return {
      criteria: [
        'Location relevance',
        'Industry or business-type relevance',
        'Sufficient contact or web presence for follow-up',
      ],
    }
  }

  async classifyLead(): Promise<LeadClassificationResult> {
    await delay(200)
    return {
      relevant: true,
      confidence: null,
      rationale: 'Mock classification — replace with real AI provider in production.',
    }
  }

  async scoreLead(): Promise<LeadScoringResult> {
    await delay(200)
    return {
      verificationScore: null,
      relevanceScore: 75,
      intentScore: null,
      overallQualityScore: 70,
      reasons: [
        {
          signal: 'mock_relevance',
          impact: 15,
          polarity: 'positive',
          explanation: 'Mock relevance signal for development only',
        },
      ],
    }
  }
}

function detectLeadTypes(lower: string): string[] {
  const map: Array<[RegExp, string]> = [
    [/\bsuper\s*stockists?\b/, 'Super Stockist'],
    [/\bdistributors?\b/, 'Distributor'],
    [/\bdealers?\b/, 'Dealer'],
    [/\bretailers?\b/, 'Retailer'],
    [/\bwholesalers?\b/, 'Wholesaler'],
    [/\bbuyers?\b/, 'Buyer'],
    [/\binvestors?\b/, 'Investor'],
    [/\bimporters?\b/, 'Importer'],
    [/\bexporters?\b/, 'Exporter'],
    [/\bmanufacturers?\b/, 'Manufacturer'],
    [/\bsuppliers?\b/, 'Supplier'],
    [/\bservice clients?\b|\bsme\b|\bsmall and medium\b/, 'Service Client'],
    [/\bbusiness clients?\b/, 'Business Client'],
    [/\bhospitals?\b|\bdiagnostic\b/, 'Business Client'],
    [/\bpartners?\b/, 'Partner'],
    [/\bcontractors?\b/, 'Contractor'],
    [/\bagents?\b/, 'Agent'],
    [/\bcustomers?\b/, 'Customer'],
    [/\btenants?\b/, 'Tenant'],
    [/\bsellers?\b/, 'Seller'],
  ]
  const found = map.filter(([re]) => re.test(lower)).map(([, label]) => label)
  return unique(found.length ? found : ['Business Client'])
}

function detectBusinessTypes(lower: string, leadTypes: string[]): string[] {
  const fromLeads = leadTypes.filter((t) =>
    [
      'Distributor',
      'Super Stockist',
      'Dealer',
      'Retailer',
      'Wholesaler',
      'Manufacturer',
      'Importer',
      'Exporter',
    ].includes(t),
  )
  const extras: string[] = []
  if (/\bsme\b|small and medium/.test(lower)) extras.push('SME')
  if (/\bstartup/.test(lower)) extras.push('Startup')
  if (/\benterprise/.test(lower)) extras.push('Enterprise')
  if (/\bhospitals?\b|\bdiagnostic/.test(lower)) extras.push('Enterprise')
  if (/\bservice/.test(lower)) extras.push('Service Provider')
  return unique(fromLeads.length ? [...fromLeads, ...extras] : extras.length ? extras : ['SME'])
}

function detectIndustries(lower: string, fallback: string): string[] {
  const map: Array<[RegExp, string]> = [
    [/\bcosmetics?\b|\bbeauty\b|\bherbal\b/, 'Cosmetics'],
    [/\bfmcg\b/, 'FMCG'],
    [/\breal estate\b|\bproperty\b/, 'Real Estate'],
    [/\bwebsite\b|\bsoftware\b|\bit services?\b|\bweb development\b/, 'IT / Software'],
    [/\bpharma\b|\bhospital\b|\bdiagnostic\b/, 'Healthcare'],
    [/\bmosquito\b|\brepellent\b/, 'FMCG'],
    [/\bagriculture\b/, 'Agriculture'],
    [/\bautomobile\b/, 'Automobile'],
    [/\bconstruction\b/, 'Construction'],
    [/\beducation\b/, 'Education'],
    [/\bhospitality\b/, 'Hospitality'],
  ]
  const found = map.filter(([re]) => re.test(lower)).map(([, label]) => label)
  return unique(found.length ? found : [fallback])
}

function detectGeography(
  lower: string,
  biz: AnalyzeRequirementInput['businessProfile'],
): {
  countries: string[]
  states: string[]
  cities: string[]
  locations: string[]
} {
  const countries: string[] = []
  const states: string[] = []
  const cities: string[] = []

  if (/\bindia\b/.test(lower) || biz.country === 'India') countries.push('India')

  const stateMap: Array<[RegExp, string]> = [
    [/\bwest bengal\b|\bnorth bengal\b/, 'West Bengal'],
    [/\bbihar\b/, 'Bihar'],
    [/\bmaharashtra\b/, 'Maharashtra'],
    [/\bdelhi\b/, 'Delhi'],
    [/\bkarnataka\b/, 'Karnataka'],
    [/\btamil nadu\b/, 'Tamil Nadu'],
  ]
  stateMap.forEach(([re, label]) => {
    if (re.test(lower)) states.push(label)
  })

  const cityMap: Array<[RegExp, string]> = [
    [/\bkolkata\b/, 'Kolkata'],
    [/\bsiliguri\b/, 'Siliguri'],
    [/\bdurgapur\b/, 'Durgapur'],
    [/\bnorth 24 parganas\b/, 'North 24 Parganas'],
    [/\bmumbai\b/, 'Mumbai'],
    [/\bbengaluru\b|\bbangalore\b/, 'Bengaluru'],
  ]
  cityMap.forEach(([re, label]) => {
    if (re.test(lower)) cities.push(label)
  })

  if (!countries.length && (states.length || cities.length)) countries.push('India')
  if (!states.length && !cities.length) {
    if (biz.state) states.push(biz.state)
    if (biz.city) cities.push(biz.city)
    if (biz.country) countries.push(biz.country)
  }

  const locations = unique([...states, ...cities, ...countries])
  return {
    countries: unique(countries),
    states: unique(states),
    cities: unique(cities),
    locations,
  }
}

function detectProducts(lower: string, businessProducts: string[]): string[] {
  const found: string[] = []
  if (/\bmosquito\b|\brepellent\b/.test(lower)) found.push('Mosquito Repellent')
  if (/\bherbal\b/.test(lower)) found.push('Herbal Products')
  if (/\bcosmetics?\b|\bbeauty\b/.test(lower)) found.push('Cosmetics')
  if (/\bapartment\b|\b2-?3\s*bhk\b|\bproperty\b/.test(lower)) found.push('Residential Property')
  return unique(found.length ? found : businessProducts.slice(0, 3))
}

function detectServices(lower: string, businessServices: string[]): string[] {
  const found: string[] = []
  if (/\bwebsite\b|\bweb development\b/.test(lower)) found.push('Website Development')
  if (/\bsoftware\b/.test(lower)) found.push('Software Solutions')
  if (/\bcrm\b/.test(lower)) found.push('CRM Setup')
  return unique(found.length ? found : businessServices.slice(0, 3))
}

function buildIncludeKeywords(input: {
  leadTypes: string[]
  industries: string[]
  products: string[]
  services: string[]
  locations: string[]
}): string[] {
  const keywords: string[] = []
  const industry = input.industries[0]?.toLowerCase()
  input.leadTypes.forEach((lead) => {
    keywords.push(`${industry ?? 'business'} ${lead.toLowerCase()}`)
    if (industry === 'cosmetics') {
      keywords.push(`beauty products ${lead.toLowerCase()}`)
      keywords.push(`cosmetics ${lead.toLowerCase()}`)
    }
    if (industry === 'fmcg') keywords.push(`fmcg ${lead.toLowerCase()}`)
  })
  input.products.forEach((p) => keywords.push(p.toLowerCase()))
  input.services.forEach((s) => keywords.push(s.toLowerCase()))
  if (industry === 'cosmetics') keywords.push('cosmetics wholesaler')
  return unique(keywords).slice(0, 12)
}

/** Helper for empty analysis shells in manual mode */
export function blankAnalysis(): CampaignAnalysis {
  const t = emptyTargeting()
  return {
    campaignSummary: '',
    suggestedCampaignName: '',
    targetIndustry: t.targetIndustries,
    targetBusinessTypes: t.targetBusinessTypes,
    targetLeadTypes: t.targetLeadTypes,
    products: t.products,
    services: t.services,
    countries: t.countries,
    states: t.states,
    cities: t.cities,
    locations: t.locations,
    includeKeywords: t.includeKeywords,
    excludeKeywords: t.excludeKeywords,
    idealCustomerProfile: '',
    qualificationCriteria: [],
    exclusionCriteria: [],
    confidence: null,
  }
}
