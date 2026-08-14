import type {
  BusinessAnalyticsSnapshot,
  BusinessListItem,
  BusinessMember,
  BusinessMemberRole,
  BusinessOffering,
  BusinessProfile,
  BusinessStatus,
  CreateBusinessInput,
  UpdateBusinessInput,
} from '@/types'
import { seedData, slugify } from '@/data/seed'
import { AppError } from '@/lib/errors'
import {
  delay,
  requireAuthContext,
  requirePermission,
  requireTenantBusiness,
} from '@/services/session/context'
import { AUDIT_ACTIONS } from '@/types'
import { subscriptionLimitService } from '@/services/limits/subscriptionLimitService'
import { permissionService } from '@/services/permissions/permissionService'

function defaultOnboarding() {
  return {
    profileCompleted: false,
    offeringsAdded: false,
    campaignCreated: false,
    campaignActivated: false,
  }
}

function defaultCampaignDefaults() {
  return {
    timezone: 'Asia/Kolkata',
    defaultDailyLeadLimit: 10 as number | null,
    defaultNotificationEnabled: true,
  }
}

function ensureBusinessShape(business: BusinessProfile): BusinessProfile {
  if (!business.slug) business.slug = slugify(business.name)
  if (business.businessTypeCustom === undefined) business.businessTypeCustom = null
  if (business.contactEmail === undefined) business.contactEmail = business.email
  if (business.contactPhone === undefined) business.contactPhone = business.phone
  if (business.deletedAt === undefined) business.deletedAt = null
  if (!business.onboarding) business.onboarding = defaultOnboarding()
  if (!business.campaignDefaults) business.campaignDefaults = defaultCampaignDefaults()
  return business
}

function setupProgress(business: BusinessProfile): number {
  const flags = [
    business.onboarding.profileCompleted,
    business.onboarding.offeringsAdded,
    business.onboarding.campaignCreated,
    business.onboarding.campaignActivated,
  ]
  return Math.round((flags.filter(Boolean).length / flags.length) * 100)
}

function toListItem(business: BusinessProfile): BusinessListItem {
  ensureBusinessShape(business)
  const campaigns = seedData.campaigns.filter((c) => c.businessId === business.id)
  const leads = seedData.leads.filter((l) => l.businessId === business.id)
  return {
    ...business,
    campaignCount: campaigns.length,
    activeCampaignCount: campaigns.filter((c) => c.status === 'active').length,
    leadCount: leads.length,
    newLeadCount: leads.filter((l) => l.status === 'new' || l.status === 'discovered').length,
    qualifiedLeadCount: leads.filter(
      (l) =>
        (l as { qualificationStatus?: string }).qualificationStatus === 'qualified' ||
        (typeof (l as { qualityScore?: number }).qualityScore === 'number' &&
          ((l as { qualityScore?: number }).qualityScore ?? 0) >= 70),
    ).length,
    setupProgress: setupProgress(business),
  }
}

function uniqueSlug(tenantId: string, name: string, excludeId?: string): string {
  const base = slugify(name) || 'business'
  let candidate = base
  let i = 2
  while (
    seedData.businesses.some(
      (b) =>
        b.tenantId === tenantId &&
        b.slug === candidate &&
        b.id !== excludeId &&
        !b.deletedAt,
    )
  ) {
    candidate = `${base}-${i}`
    i += 1
  }
  return candidate
}

function audit(
  ctx: { user: { id: string }; tenant: { id: string } },
  action: string,
  businessId: string,
  metadata?: Record<string, unknown> | null,
) {
  seedData.auditLogs.unshift({
    id: `audit_${crypto.randomUUID()}`,
    userId: ctx.user.id,
    tenantId: ctx.tenant.id,
    businessId,
    action,
    entityType: 'business',
    entityId: businessId,
    metadata: metadata ?? null,
    timestamp: new Date().toISOString(),
    ipAddress: null,
  })
}

function pauseCampaignsForBusiness(businessId: string, tenantId: string) {
  const now = new Date().toISOString()
  for (const campaign of seedData.campaigns) {
    if (campaign.tenantId !== tenantId || campaign.businessId !== businessId) continue
    if (campaign.status === 'active') {
      campaign.status = 'paused'
      campaign.scheduleEnabled = false
      campaign.updatedAt = now
    }
  }
}

/**
 * Multi-business management — tenant-isolated.
 * Never trusts client-submitted tenantId / ownership fields.
 */
export const businessService = {
  async listBusinesses(options?: {
    includeArchived?: boolean
    includePaused?: boolean
    search?: string
    status?: BusinessStatus | 'all'
    sort?: 'name' | 'updated' | 'leads'
  }): Promise<BusinessListItem[]> {
    await delay()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'business.view')
    let rows = seedData.businesses
      .filter((b) => b.tenantId === ctx.tenant.id && !b.deletedAt)
      .filter((b) => permissionService.canAccessBusiness(b.id))

    if (options?.status && options.status !== 'all') {
      rows = rows.filter((b) => b.status === options.status)
    } else if (!options?.includeArchived) {
      rows = rows.filter((b) => b.status !== 'archived')
    }
    if (!options?.includePaused && options?.status !== 'paused') {
      // still show paused in lists by default when includePaused undefined — show active+paused
    }

    if (options?.search?.trim()) {
      const q = options.search.trim().toLowerCase()
      rows = rows.filter(
        (b) =>
          b.name.toLowerCase().includes(q) ||
          b.industry.toLowerCase().includes(q) ||
          b.businessType.toLowerCase().includes(q) ||
          (b.city ?? '').toLowerCase().includes(q) ||
          (b.slug ?? '').toLowerCase().includes(q),
      )
    }

    const items = rows.map(toListItem)
    const sort = options?.sort ?? 'name'
    items.sort((a, b) => {
      if (sort === 'leads') return b.leadCount - a.leadCount
      if (sort === 'updated') return b.updatedAt.localeCompare(a.updatedAt)
      return a.name.localeCompare(b.name)
    })
    return items
  },

  async getBusiness(businessId: string): Promise<BusinessListItem> {
    await delay()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'business.view')
    if (!permissionService.canAccessBusiness(businessId)) {
      throw new AppError('Business not found', { code: 'not_found', status: 404 })
    }
    const business = requireTenantBusiness(ctx, businessId, { allowArchived: true })
    return toListItem(business)
  },

  async getAnalytics(businessId: string): Promise<BusinessAnalyticsSnapshot> {
    await delay()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'analytics.view')
    const business = requireTenantBusiness(ctx, businessId, { allowArchived: true })
    if (!permissionService.canAccessBusiness(businessId)) {
      throw new AppError('Business not found', { code: 'not_found', status: 404 })
    }
    const campaigns = seedData.campaigns.filter(
      (c) => c.tenantId === ctx.tenant.id && c.businessId === businessId,
    )
    const leads = seedData.leads.filter(
      (l) => l.tenantId === ctx.tenant.id && l.businessId === businessId,
    )
    const scores = leads
      .map((l) => (l as { qualityScore?: number | null }).qualityScore)
      .filter((s): s is number => typeof s === 'number')
    const creditsUsed = seedData.creditTransactions
      .filter((t) => t.tenantId === ctx.tenant.id && t.businessId === businessId && t.amount < 0)
      .reduce((sum, t) => sum + Math.abs(t.amount), 0)
    return {
      businessId: business.id,
      businessName: business.name,
      totalCampaigns: campaigns.length,
      activeCampaigns: campaigns.filter((c) => c.status === 'active').length,
      totalLeads: leads.length,
      newLeads: leads.filter((l) => l.status === 'new' || l.status === 'discovered').length,
      verifiedLeads: leads.filter(
        (l) =>
          l.verificationStatus === 'verified' || l.verificationStatus === 'partially_verified',
      ).length,
      qualifiedLeads: leads.filter(
        (l) => (l as { qualificationStatus?: string }).qualificationStatus === 'qualified',
      ).length,
      averageQualityScore:
        scores.length === 0
          ? null
          : Math.round(scores.reduce((a, b) => a + b, 0) / scores.length),
      creditsUsed,
    }
  },

  async createBusiness(input: CreateBusinessInput): Promise<BusinessProfile> {
    await delay()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'business.create')

    const allowed = await subscriptionLimitService.canCreateBusiness(ctx.tenant.id)
    if (!allowed.allowed) {
      throw new AppError(
        allowed.reason ??
          'You have reached the business limit for your current plan. Upgrade to add more businesses.',
        { code: 'validation_failed', status: 400 },
      )
    }

    if (!input.name.trim() || !input.businessType.trim() || !input.industry.trim() || !input.country.trim()) {
      throw new AppError('Name, business type, industry, and country are required', {
        code: 'validation_failed',
        status: 400,
      })
    }

    const now = new Date().toISOString()
    const business: BusinessProfile = {
      id: `biz_${crypto.randomUUID()}`,
      tenantId: ctx.tenant.id,
      name: input.name.trim(),
      slug: uniqueSlug(ctx.tenant.id, input.name),
      businessType: input.businessType.trim(),
      businessTypeCustom:
        input.businessType === 'OTHER' ? input.businessTypeCustom?.trim() || null : null,
      industry: input.industry.trim(),
      description: input.description?.trim() ?? '',
      products: input.products ?? [],
      services: input.services ?? [],
      website: input.website?.trim() || null,
      email: input.email?.trim() || input.contactEmail?.trim() || null,
      phone: input.phone?.trim() || input.contactPhone?.trim() || null,
      contactEmail: input.contactEmail?.trim() || input.email?.trim() || null,
      contactPhone: input.contactPhone?.trim() || input.phone?.trim() || null,
      address: input.address?.trim() || null,
      city: input.city?.trim() || null,
      state: input.state?.trim() || null,
      country: input.country.trim(),
      postalCode: input.postalCode?.trim() || null,
      targetMarket: input.targetMarket?.trim() || null,
      logoUrl: null,
      status: 'active',
      archivedAt: null,
      deletedAt: null,
      onboarding: {
        profileCompleted: true,
        offeringsAdded: Boolean((input.products?.length ?? 0) + (input.services?.length ?? 0)),
        campaignCreated: false,
        campaignActivated: false,
      },
      campaignDefaults: defaultCampaignDefaults(),
      createdAt: now,
      updatedAt: now,
    }
    seedData.businesses.push(business)

    // Owner/admin auto-assigned as business admin
    if (!seedData.businessMembers) seedData.businessMembers = []
    seedData.businessMembers.push({
      id: `bm_${crypto.randomUUID()}`,
      tenantId: ctx.tenant.id,
      businessId: business.id,
      userId: ctx.user.id,
      role: 'BUSINESS_ADMIN',
      status: 'active',
      createdAt: now,
      updatedAt: now,
    })

    // Sync offerings from products/services arrays
    if (!seedData.businessOfferings) seedData.businessOfferings = []
    for (const name of business.products) {
      seedData.businessOfferings.push({
        id: `bo_${crypto.randomUUID()}`,
        tenantId: ctx.tenant.id,
        businessId: business.id,
        type: 'PRODUCT',
        name,
        description: '',
        category: null,
        keywords: [],
        active: true,
        createdAt: now,
        updatedAt: now,
      })
    }
    for (const name of business.services) {
      seedData.businessOfferings.push({
        id: `bo_${crypto.randomUUID()}`,
        tenantId: ctx.tenant.id,
        businessId: business.id,
        type: 'SERVICE',
        name,
        description: '',
        category: null,
        keywords: [],
        active: true,
        createdAt: now,
        updatedAt: now,
      })
    }

    audit(ctx, AUDIT_ACTIONS.BUSINESS_CREATED, business.id, { name: business.name })
    return business
  },

  async updateBusiness(
    businessId: string,
    input: UpdateBusinessInput,
  ): Promise<BusinessProfile> {
    await delay()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'business.update')
    if (!permissionService.canAccessBusiness(businessId)) {
      throw new AppError('Business not found', { code: 'not_found', status: 404 })
    }
    const business = ensureBusinessShape(
      requireTenantBusiness(ctx, businessId, { allowArchived: true }),
    )

    const {
      name,
      businessType,
      businessTypeCustom,
      industry,
      country,
      description,
      products,
      services,
      website,
      email,
      phone,
      contactEmail,
      contactPhone,
      address,
      city,
      state,
      postalCode,
      targetMarket,
      campaignDefaults,
    } = input

    if (name !== undefined) {
      business.name = name.trim()
      business.slug = uniqueSlug(ctx.tenant.id, name, business.id)
    }
    if (businessType !== undefined) business.businessType = businessType.trim()
    if (businessTypeCustom !== undefined) business.businessTypeCustom = businessTypeCustom
    if (industry !== undefined) business.industry = industry.trim()
    if (country !== undefined) business.country = country.trim()
    if (description !== undefined) business.description = description.trim()
    if (products !== undefined) business.products = products
    if (services !== undefined) business.services = services
    if (website !== undefined) business.website = website
    if (email !== undefined) business.email = email
    if (phone !== undefined) business.phone = phone
    if (contactEmail !== undefined) {
      business.contactEmail = contactEmail
      business.email = contactEmail
    }
    if (contactPhone !== undefined) {
      business.contactPhone = contactPhone
      business.phone = contactPhone
    }
    if (address !== undefined) business.address = address
    if (city !== undefined) business.city = city
    if (state !== undefined) business.state = state
    if (postalCode !== undefined) business.postalCode = postalCode
    if (targetMarket !== undefined) business.targetMarket = targetMarket
    if (campaignDefaults) {
      business.campaignDefaults = { ...business.campaignDefaults, ...campaignDefaults }
    }
    business.onboarding.profileCompleted = true
    if ((business.products.length || business.services.length) > 0) {
      business.onboarding.offeringsAdded = true
    }
    business.updatedAt = new Date().toISOString()

    audit(ctx, AUDIT_ACTIONS.BUSINESS_UPDATED, business.id, { fields: Object.keys(input) })
    return business
  },

  async pauseBusiness(businessId: string): Promise<BusinessProfile> {
    await delay()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'business.update')
    const business = requireTenantBusiness(ctx, businessId)
    if (business.status === 'paused') return business
    business.status = 'paused'
    business.updatedAt = new Date().toISOString()
    pauseCampaignsForBusiness(business.id, ctx.tenant.id)
    audit(ctx, AUDIT_ACTIONS.BUSINESS_PAUSED, business.id)
    return business
  },

  async resumeBusiness(businessId: string): Promise<BusinessProfile> {
    await delay()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'business.update')
    const business = requireTenantBusiness(ctx, businessId, { allowArchived: true })
    if (business.status === 'archived') {
      throw new AppError('Restore the business before resuming.', {
        code: 'validation_failed',
        status: 400,
      })
    }
    business.status = 'active'
    business.updatedAt = new Date().toISOString()
    audit(ctx, AUDIT_ACTIONS.BUSINESS_RESUMED, business.id)
    return business
  },

  async archiveBusiness(businessId: string): Promise<BusinessProfile> {
    await delay()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'business.archive')
    const business = requireTenantBusiness(ctx, businessId, { allowArchived: true })
    if (business.status === 'archived') return business
    business.status = 'archived'
    business.archivedAt = new Date().toISOString()
    business.updatedAt = business.archivedAt
    pauseCampaignsForBusiness(business.id, ctx.tenant.id)
    // Soft-archive active campaigns
    for (const campaign of seedData.campaigns) {
      if (
        campaign.tenantId === ctx.tenant.id &&
        campaign.businessId === businessId &&
        campaign.status !== 'archived'
      ) {
        campaign.status = 'archived'
        campaign.archivedAt = business.archivedAt
        campaign.scheduleEnabled = false
        campaign.updatedAt = business.archivedAt
      }
    }
    audit(ctx, AUDIT_ACTIONS.BUSINESS_ARCHIVED, business.id)
    return business
  },

  async restoreBusiness(businessId: string): Promise<BusinessProfile> {
    await delay()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'business.restore')
    const business = requireTenantBusiness(ctx, businessId, { allowArchived: true })
    if (business.status === 'active') return business

    const allowed = await subscriptionLimitService.canCreateBusiness(ctx.tenant.id)
    if (!allowed.allowed) {
      throw new AppError(
        allowed.reason ??
          'You have reached the business limit for your current plan. Upgrade to restore this business.',
        { code: 'validation_failed', status: 400 },
      )
    }

    business.status = 'active'
    business.archivedAt = null
    business.deletedAt = null
    business.updatedAt = new Date().toISOString()
    audit(ctx, AUDIT_ACTIONS.BUSINESS_RESTORED, business.id)
    return business
  },

  async setActiveBusiness(businessId: string): Promise<BusinessProfile> {
    await delay()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'business.view')
    if (!permissionService.canAccessBusiness(businessId)) {
      throw new AppError('Business not found', { code: 'not_found', status: 404 })
    }
    const business = requireTenantBusiness(ctx, businessId, { allowArchived: false })
    if (business.status === 'paused') {
      // Allow switching to paused for viewing, but not for generation
    }
    audit(ctx, AUDIT_ACTIONS.BUSINESS_SWITCHED, business.id, { name: business.name })
    return business
  },

  async listOfferings(businessId: string): Promise<BusinessOffering[]> {
    await delay()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'business.view')
    requireTenantBusiness(ctx, businessId, { allowArchived: true })
    if (!seedData.businessOfferings) seedData.businessOfferings = []
    return seedData.businessOfferings.filter(
      (o) => o.tenantId === ctx.tenant.id && o.businessId === businessId && o.active,
    )
  },

  async addOffering(input: {
    businessId: string
    type: 'PRODUCT' | 'SERVICE'
    name: string
    description?: string
    category?: string | null
    keywords?: string[]
  }): Promise<BusinessOffering> {
    await delay()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'business.update')
    const business = requireTenantBusiness(ctx, input.businessId)
    if (!input.name.trim()) {
      throw new AppError('Offering name is required', { code: 'validation_failed', status: 400 })
    }
    if (!seedData.businessOfferings) seedData.businessOfferings = []
    const now = new Date().toISOString()
    const offering: BusinessOffering = {
      id: `bo_${crypto.randomUUID()}`,
      tenantId: ctx.tenant.id,
      businessId: business.id,
      type: input.type,
      name: input.name.trim(),
      description: input.description?.trim() ?? '',
      category: input.category ?? null,
      keywords: input.keywords ?? [],
      active: true,
      createdAt: now,
      updatedAt: now,
    }
    seedData.businessOfferings.unshift(offering)
    if (input.type === 'PRODUCT') business.products = [...business.products, offering.name]
    else business.services = [...business.services, offering.name]
    business.onboarding.offeringsAdded = true
    business.updatedAt = now
    return offering
  },

  async listMembers(businessId: string): Promise<BusinessMember[]> {
    await delay()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'team.view')
    requireTenantBusiness(ctx, businessId, { allowArchived: true })
    if (!seedData.businessMembers) seedData.businessMembers = []
    return seedData.businessMembers.filter(
      (m) => m.tenantId === ctx.tenant.id && m.businessId === businessId,
    )
  },

  async addMember(input: {
    businessId: string
    userId: string
    role: BusinessMemberRole
  }): Promise<BusinessMember> {
    await delay()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'team.invite')
    requireTenantBusiness(ctx, input.businessId)
    const tenantMember = seedData.members.find(
      (m) =>
        m.tenantId === ctx.tenant.id &&
        m.userId === input.userId &&
        m.status === 'active',
    )
    if (!tenantMember) {
      throw new AppError('User must be an active tenant member first', {
        code: 'validation_failed',
        status: 400,
      })
    }
    if (!seedData.businessMembers) seedData.businessMembers = []
    const existing = seedData.businessMembers.find(
      (m) =>
        m.businessId === input.businessId &&
        m.userId === input.userId &&
        m.status === 'active',
    )
    if (existing) return existing
    const now = new Date().toISOString()
    const member: BusinessMember = {
      id: `bm_${crypto.randomUUID()}`,
      tenantId: ctx.tenant.id,
      businessId: input.businessId,
      userId: input.userId,
      role: input.role,
      status: 'active',
      createdAt: now,
      updatedAt: now,
    }
    seedData.businessMembers.push(member)
    audit(ctx, AUDIT_ACTIONS.BUSINESS_MEMBER_ADDED, input.businessId, {
      userId: input.userId,
      role: input.role,
    })
    return member
  },

  async removeMember(businessId: string, memberId: string): Promise<void> {
    await delay()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'team.remove')
    requireTenantBusiness(ctx, businessId)
    if (!seedData.businessMembers) return
    const member = seedData.businessMembers.find(
      (m) => m.id === memberId && m.businessId === businessId && m.tenantId === ctx.tenant.id,
    )
    if (!member) {
      throw new AppError('Member not found', { code: 'not_found', status: 404 })
    }
    member.status = 'archived'
    member.updatedAt = new Date().toISOString()
    audit(ctx, AUDIT_ACTIONS.BUSINESS_MEMBER_REMOVED, businessId, {
      userId: member.userId,
    })
  },

  refreshOnboardingFlags(businessId: string): void {
    const business = seedData.businesses.find((b) => b.id === businessId)
    if (!business) return
    ensureBusinessShape(business)
    const campaigns = seedData.campaigns.filter((c) => c.businessId === businessId)
    business.onboarding.campaignCreated = campaigns.length > 0
    business.onboarding.campaignActivated = campaigns.some((c) => c.status === 'active')
    if (!seedData.businessOfferings) seedData.businessOfferings = []
    const offerings = seedData.businessOfferings.filter((o) => o.businessId === businessId)
    business.onboarding.offeringsAdded =
      offerings.length > 0 || business.products.length > 0 || business.services.length > 0
  },
}
