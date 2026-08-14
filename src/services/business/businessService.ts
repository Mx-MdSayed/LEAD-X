import type {
  BusinessListItem,
  BusinessProfile,
  CreateBusinessInput,
  UpdateBusinessInput,
} from '@/types'
import { seedData } from '@/data/seed'
import { AppError } from '@/lib/errors'
import {
  delay,
  requireAuthContext,
  requirePermission,
  requireTenantBusiness,
} from '@/services/session/context'
import { AUDIT_ACTIONS } from '@/types'
import { subscriptionLimitService } from '@/services/limits/subscriptionLimitService'

function toListItem(business: BusinessProfile): BusinessListItem {
  return {
    ...business,
    campaignCount: seedData.campaigns.filter((c) => c.businessId === business.id).length,
    leadCount: seedData.leads.filter((l) => l.businessId === business.id).length,
  }
}

export const businessService = {
  async listBusinesses(options?: {
    includeArchived?: boolean
    search?: string
  }): Promise<BusinessListItem[]> {
    await delay()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'business.view')
    let rows = seedData.businesses.filter((b) => b.tenantId === ctx.tenant.id)
    if (!options?.includeArchived) {
      rows = rows.filter((b) => b.status === 'active')
    }
    if (options?.search?.trim()) {
      const q = options.search.trim().toLowerCase()
      rows = rows.filter(
        (b) =>
          b.name.toLowerCase().includes(q) ||
          b.industry.toLowerCase().includes(q) ||
          b.businessType.toLowerCase().includes(q) ||
          (b.city ?? '').toLowerCase().includes(q),
      )
    }
    return rows.map(toListItem)
  },

  async getBusiness(businessId: string): Promise<BusinessListItem> {
    await delay()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'business.view')
    // Isolation: foreign tenant IDs look like "not found"
    const business = requireTenantBusiness(ctx, businessId, { allowArchived: true })
    return toListItem(business)
  },

  async createBusiness(input: CreateBusinessInput): Promise<BusinessProfile> {
    await delay()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'business.create')

    const allowed = await subscriptionLimitService.canCreateBusiness(ctx.tenant.id)
    if (!allowed.allowed) {
      throw new AppError(allowed.reason ?? 'Business limit reached for your plan', {
        code: 'validation_failed',
        status: 400,
      })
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
      businessType: input.businessType.trim(),
      industry: input.industry.trim(),
      description: input.description?.trim() ?? '',
      products: input.products ?? [],
      services: input.services ?? [],
      website: input.website?.trim() || null,
      email: input.email?.trim() || null,
      phone: input.phone?.trim() || null,
      address: input.address?.trim() || null,
      city: input.city?.trim() || null,
      state: input.state?.trim() || null,
      country: input.country.trim(),
      postalCode: input.postalCode?.trim() || null,
      targetMarket: input.targetMarket?.trim() || null,
      logoUrl: null,
      status: 'active',
      archivedAt: null,
      createdAt: now,
      updatedAt: now,
    }
    seedData.businesses.push(business)
    seedData.auditLogs.unshift({
      id: `audit_${crypto.randomUUID()}`,
      userId: ctx.user.id,
      tenantId: ctx.tenant.id,
      businessId: business.id,
      action: AUDIT_ACTIONS.BUSINESS_CREATED,
      entityType: 'business',
      entityId: business.id,
      metadata: { name: business.name },
      timestamp: now,
      ipAddress: null,
    })
    return business
  },

  async updateBusiness(
    businessId: string,
    input: UpdateBusinessInput,
  ): Promise<BusinessProfile> {
    await delay()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'business.update')
    const business = requireTenantBusiness(ctx, businessId, { allowArchived: true })

    // Never allow client to mutate ownership / system fields
    const {
      name,
      businessType,
      industry,
      country,
      description,
      products,
      services,
      website,
      email,
      phone,
      address,
      city,
      state,
      postalCode,
      targetMarket,
    } = input

    if (name !== undefined) business.name = name.trim()
    if (businessType !== undefined) business.businessType = businessType.trim()
    if (industry !== undefined) business.industry = industry.trim()
    if (country !== undefined) business.country = country.trim()
    if (description !== undefined) business.description = description.trim()
    if (products !== undefined) business.products = products
    if (services !== undefined) business.services = services
    if (website !== undefined) business.website = website
    if (email !== undefined) business.email = email
    if (phone !== undefined) business.phone = phone
    if (address !== undefined) business.address = address
    if (city !== undefined) business.city = city
    if (state !== undefined) business.state = state
    if (postalCode !== undefined) business.postalCode = postalCode
    if (targetMarket !== undefined) business.targetMarket = targetMarket
    business.updatedAt = new Date().toISOString()

    seedData.auditLogs.unshift({
      id: `audit_${crypto.randomUUID()}`,
      userId: ctx.user.id,
      tenantId: ctx.tenant.id,
      businessId: business.id,
      action: AUDIT_ACTIONS.BUSINESS_UPDATED,
      entityType: 'business',
      entityId: business.id,
      metadata: { fields: Object.keys(input) },
      timestamp: business.updatedAt,
      ipAddress: null,
    })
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
    seedData.auditLogs.unshift({
      id: `audit_${crypto.randomUUID()}`,
      userId: ctx.user.id,
      tenantId: ctx.tenant.id,
      businessId: business.id,
      action: AUDIT_ACTIONS.BUSINESS_ARCHIVED,
      entityType: 'business',
      entityId: business.id,
      metadata: null,
      timestamp: business.updatedAt,
      ipAddress: null,
    })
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
      throw new AppError(allowed.reason ?? 'Business limit reached for your plan', {
        code: 'validation_failed',
        status: 400,
      })
    }

    business.status = 'active'
    business.archivedAt = null
    business.updatedAt = new Date().toISOString()
    seedData.auditLogs.unshift({
      id: `audit_${crypto.randomUUID()}`,
      userId: ctx.user.id,
      tenantId: ctx.tenant.id,
      businessId: business.id,
      action: AUDIT_ACTIONS.BUSINESS_RESTORED,
      entityType: 'business',
      entityId: business.id,
      metadata: null,
      timestamp: business.updatedAt,
      ipAddress: null,
    })
    return business
  },

  /**
   * Validates switch target. UI preference is updated by caller after success.
   * Never switches to foreign-tenant businesses.
   */
  async setActiveBusiness(businessId: string): Promise<BusinessProfile> {
    await delay()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'business.view')
    const business = requireTenantBusiness(ctx, businessId, { allowArchived: false })
    seedData.auditLogs.unshift({
      id: `audit_${crypto.randomUUID()}`,
      userId: ctx.user.id,
      tenantId: ctx.tenant.id,
      businessId: business.id,
      action: AUDIT_ACTIONS.BUSINESS_SWITCHED,
      entityType: 'business',
      entityId: business.id,
      metadata: { name: business.name },
      timestamp: new Date().toISOString(),
      ipAddress: null,
    })
    return business
  },
}
