import type {
  Campaign,
  CampaignListItem,
  CampaignTargeting,
  CampaignTargetingVersion,
  CreateCampaignInput,
  TargetingVersionSource,
  UpdateCampaignInput,
} from '@/types'
import { AUDIT_ACTIONS } from '@/types'
import { seedData } from '@/data/seed'
import { AppError } from '@/lib/errors'
import {
  delay,
  requireAuthContext,
  requirePermission,
  requireTenantBusiness,
} from '@/services/session/context'
import { subscriptionLimitService } from '@/services/limits/subscriptionLimitService'
import { businessService } from '@/services/business/businessService'

function toListItem(campaign: Campaign): CampaignListItem {
  const business = seedData.businesses.find((b) => b.id === campaign.businessId)
  const leads = seedData.leads.filter((l) => l.campaignId === campaign.id)
  const verified = leads.filter((l) => l.verificationStatus === 'verified').length
  return {
    ...campaign,
    businessName: business?.name ?? 'Unknown business',
    leadCount: leads.length,
    // Only report verified count from real lead statuses — never fabricate
    verifiedLeadCount: leads.length ? verified : null,
  }
}

function requireCampaign(ctx: { tenant: { id: string } }, campaignId: string): Campaign {
  const campaign = seedData.campaigns.find((c) => c.id === campaignId)
  if (!campaign || campaign.tenantId !== ctx.tenant.id) {
    throw new AppError('Campaign not found', { code: 'not_found', status: 404 })
  }
  return campaign
}

function recordActivity(
  campaign: Campaign,
  actorUserId: string,
  type: string,
  summary: string,
) {
  seedData.campaignActivities.unshift({
    id: `cact_${crypto.randomUUID()}`,
    campaignId: campaign.id,
    tenantId: campaign.tenantId,
    businessId: campaign.businessId,
    actorUserId,
    type,
    summary,
    createdAt: new Date().toISOString(),
  })
}

function audit(
  ctx: { user: { id: string }; tenant: { id: string } },
  action: string,
  campaign: Campaign,
  metadata?: Record<string, unknown> | null,
) {
  seedData.auditLogs.unshift({
    id: `audit_${crypto.randomUUID()}`,
    userId: ctx.user.id,
    tenantId: ctx.tenant.id,
    businessId: campaign.businessId,
    action,
    entityType: 'campaign',
    entityId: campaign.id,
    metadata: metadata ?? null,
    timestamp: new Date().toISOString(),
    ipAddress: null,
  })
}

function createTargetingVersion(input: {
  campaign: Campaign
  targeting: CampaignTargeting
  requirement: string
  source: TargetingVersionSource
  createdBy: string
  note?: string | null
}): CampaignTargetingVersion {
  const existing = seedData.targetingVersions.filter(
    (v) => v.campaignId === input.campaign.id,
  )
  const version = (existing.reduce((max, v) => Math.max(max, v.version), 0) || 0) + 1
  const entry: CampaignTargetingVersion = {
    id: `ctv_${crypto.randomUUID()}`,
    campaignId: input.campaign.id,
    tenantId: input.campaign.tenantId,
    businessId: input.campaign.businessId,
    version,
    targetingSnapshot: structuredClone(input.targeting),
    naturalLanguageRequirement: input.requirement,
    source: input.source,
    createdBy: input.createdBy,
    createdAt: new Date().toISOString(),
    note: input.note ?? null,
  }
  seedData.targetingVersions.push(entry)
  return entry
}

function assertTargetingReady(targeting: CampaignTargeting) {
  if (!targeting.targetLeadTypes.length) {
    throw new AppError('At least one lead type is required', {
      code: 'validation_failed',
      status: 400,
    })
  }
  if (!targeting.locations.length && !targeting.states.length && !targeting.cities.length) {
    throw new AppError('At least one location is required', {
      code: 'validation_failed',
      status: 400,
    })
  }
}

export const campaignService = {
  async listCampaigns(options?: {
    businessId?: string | null
    includeArchived?: boolean
  }): Promise<CampaignListItem[]> {
    await delay()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'campaign.view')
    let rows = seedData.campaigns.filter((c) => c.tenantId === ctx.tenant.id)
    if (options?.businessId) {
      requireTenantBusiness(ctx, options.businessId, { allowArchived: true })
      rows = rows.filter((c) => c.businessId === options.businessId)
    }
    if (!options?.includeArchived) {
      rows = rows.filter((c) => c.status !== 'archived')
    }
    return rows
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map(toListItem)
  },

  async getCampaign(campaignId: string): Promise<CampaignListItem> {
    await delay()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'campaign.view')
    return toListItem(requireCampaign(ctx, campaignId))
  },

  async listTargetingVersions(campaignId: string): Promise<CampaignTargetingVersion[]> {
    await delay()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'campaign.view')
    requireCampaign(ctx, campaignId)
    return seedData.targetingVersions
      .filter((v) => v.campaignId === campaignId && v.tenantId === ctx.tenant.id)
      .sort((a, b) => b.version - a.version)
  },

  async listActivities(campaignId: string) {
    await delay()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'campaign.view')
    requireCampaign(ctx, campaignId)
    return seedData.campaignActivities.filter(
      (a) => a.campaignId === campaignId && a.tenantId === ctx.tenant.id,
    )
  },

  async createCampaign(input: CreateCampaignInput): Promise<Campaign> {
    await delay()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'campaign.create')
    const business = requireTenantBusiness(ctx, input.businessId, { allowArchived: false })

    if (!input.name.trim()) {
      throw new AppError('Campaign name is required', {
        code: 'validation_failed',
        status: 400,
      })
    }
    assertTargetingReady(input.targeting)

    const duplicateName = seedData.campaigns.some(
      (c) =>
        c.businessId === business.id &&
        c.name.trim().toLowerCase() === input.name.trim().toLowerCase() &&
        c.status !== 'archived',
    )
    if (duplicateName) {
      throw new AppError('A campaign with this name already exists for this business', {
        code: 'validation_failed',
        status: 400,
      })
    }

    if (input.status === 'active') {
      requirePermission(ctx, 'campaign.activate')
      const limit = await subscriptionLimitService.canCreateCampaign(ctx.tenant.id)
      if (!limit.allowed) {
        throw new AppError(
          limit.reason ??
            "You've reached your active campaign limit. Upgrade your plan or pause an existing campaign.",
          { code: 'campaign_limit', status: 400 },
        )
      }
    }

    const defaults = business.campaignDefaults ?? {
      timezone: 'Asia/Kolkata',
      defaultDailyLeadLimit: null,
      defaultNotificationEnabled: true,
    }
    const now = new Date().toISOString()
    const campaign: Campaign = {
      id: `camp_${crypto.randomUUID()}`,
      tenantId: ctx.tenant.id,
      businessId: business.id,
      name: input.name.trim(),
      description: input.description?.trim() ?? '',
      naturalLanguageRequirement: input.naturalLanguageRequirement.trim(),
      status: input.status,
      targeting: structuredClone(input.targeting),
      creditsUsed: 0,
      creditsRemainingPlaceholder: null,
      priority: input.priority ?? 'normal',
      activatedAt: input.status === 'active' ? now : null,
      pausedAt: null,
      archivedAt: null,
      currentTargetingVersionId: null,
      scheduleEnabled: false,
      timezone: defaults.timezone || 'Asia/Kolkata',
      preferredRunTime: '09:00',
      daysOfWeek: [],
      nextRunAt: null,
      lastRunAt: null,
      consecutiveFailures: 0,
      allowRepeatedLeads: false,
      locationExpansionMode: 'strict',
      dailyLeadLimit: defaults.defaultDailyLeadLimit,
      maxRetries: 3,
      createdAt: now,
      updatedAt: now,
    }

    const version = createTargetingVersion({
      campaign,
      targeting: campaign.targeting,
      requirement: campaign.naturalLanguageRequirement,
      source: input.targetingSource,
      createdBy: ctx.user.id,
      note: 'Initial targeting',
    })
    campaign.currentTargetingVersionId = version.id
    seedData.campaigns.unshift(campaign)
    businessService.refreshOnboardingFlags(business.id)

    audit(ctx, AUDIT_ACTIONS.CAMPAIGN_CREATED, campaign, {
      status: campaign.status,
      name: campaign.name,
    })
    recordActivity(campaign, ctx.user.id, 'created', `Campaign created as ${campaign.status}`)
    if (campaign.status === 'active') {
      audit(ctx, AUDIT_ACTIONS.CAMPAIGN_ACTIVATED, campaign)
      recordActivity(campaign, ctx.user.id, 'activated', 'Campaign activated')
    }
    return campaign
  },

  async updateCampaign(campaignId: string, input: UpdateCampaignInput): Promise<Campaign> {
    await delay()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'campaign.update')
    const campaign = requireCampaign(ctx, campaignId)
    if (campaign.status === 'archived') {
      throw new AppError('Archived campaigns cannot be edited. Restore first.', {
        code: 'validation_failed',
        status: 400,
      })
    }

    if (input.name !== undefined) campaign.name = input.name.trim()
    if (input.description !== undefined) campaign.description = input.description.trim()
    if (input.naturalLanguageRequirement !== undefined) {
      campaign.naturalLanguageRequirement = input.naturalLanguageRequirement.trim()
    }
    if (input.priority !== undefined) campaign.priority = input.priority

    let targetingChanged = false
    if (input.targeting) {
      assertTargetingReady(input.targeting)
      campaign.targeting = structuredClone(input.targeting)
      targetingChanged = true
      const version = createTargetingVersion({
        campaign,
        targeting: campaign.targeting,
        requirement: campaign.naturalLanguageRequirement,
        source: input.targetingSource ?? 'manual',
        createdBy: ctx.user.id,
        note: 'Targeting updated',
      })
      campaign.currentTargetingVersionId = version.id
      audit(ctx, AUDIT_ACTIONS.CAMPAIGN_TARGETING_EDITED, campaign, {
        version: version.version,
      })
      recordActivity(campaign, ctx.user.id, 'targeting_edited', 'Targeting updated')
    }

    campaign.updatedAt = new Date().toISOString()
    audit(ctx, AUDIT_ACTIONS.CAMPAIGN_UPDATED, campaign, {
      fields: Object.keys(input),
      targetingChanged,
    })
    recordActivity(campaign, ctx.user.id, 'updated', 'Campaign details updated')
    if (targetingChanged) {
      try {
        const { aiQualificationService } = await import('@/services/ai/aiQualificationService')
        await aiQualificationService.markStaleForCampaign(campaign.id)
      } catch {
        /* non-fatal */
      }
    }
    return campaign
  },

  async activateCampaign(campaignId: string): Promise<Campaign> {
    await delay()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'campaign.activate')
    const campaign = requireCampaign(ctx, campaignId)
    requireTenantBusiness(ctx, campaign.businessId, { allowArchived: false })
    assertTargetingReady(campaign.targeting)

    if (campaign.status === 'active') return campaign
    if (campaign.status === 'archived') {
      throw new AppError('Restore the campaign before activating', {
        code: 'validation_failed',
        status: 400,
      })
    }

    const limit = await subscriptionLimitService.canCreateCampaign(ctx.tenant.id)
    if (!limit.allowed) {
      throw new AppError(
        limit.reason ??
          "You've reached your active campaign limit. Upgrade your plan or pause an existing campaign.",
        { code: 'campaign_limit', status: 400 },
      )
    }

    campaign.status = 'active'
    campaign.activatedAt = new Date().toISOString()
    campaign.pausedAt = null
    campaign.updatedAt = campaign.activatedAt
    audit(ctx, AUDIT_ACTIONS.CAMPAIGN_ACTIVATED, campaign)
    recordActivity(campaign, ctx.user.id, 'activated', 'Campaign activated')

    // Wire scheduler when campaign is configured for automatic discovery
    if (
      campaign.targeting.autoDiscoveryEnabled &&
      campaign.targeting.discoveryFrequency !== 'manual'
    ) {
      const { campaignSchedulerService } = await import(
        '@/services/scheduler/campaignSchedulerService'
      )
      await campaignSchedulerService.registerCampaign(campaign.id)
    }
    return campaign
  },

  async pauseCampaign(campaignId: string): Promise<Campaign> {
    await delay()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'campaign.pause')
    const campaign = requireCampaign(ctx, campaignId)
    if (campaign.status !== 'active') {
      throw new AppError('Only active campaigns can be paused', {
        code: 'validation_failed',
        status: 400,
      })
    }
    campaign.status = 'paused'
    campaign.pausedAt = new Date().toISOString()
    campaign.updatedAt = campaign.pausedAt
    campaign.scheduleEnabled = false
    campaign.nextRunAt = null
    audit(ctx, AUDIT_ACTIONS.CAMPAIGN_PAUSED, campaign)
    recordActivity(campaign, ctx.user.id, 'paused', 'Campaign paused')
    return campaign
  },

  async resumeCampaign(campaignId: string): Promise<Campaign> {
    await delay()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'campaign.resume')
    const campaign = requireCampaign(ctx, campaignId)
    if (campaign.status !== 'paused') {
      throw new AppError('Only paused campaigns can be resumed', {
        code: 'validation_failed',
        status: 400,
      })
    }
    requireTenantBusiness(ctx, campaign.businessId, { allowArchived: false })
    assertTargetingReady(campaign.targeting)

    const activeCount = seedData.campaigns.filter(
      (c) => c.tenantId === ctx.tenant.id && c.status === 'active',
    ).length
    const sub = seedData.subscriptions.find((s) => s.tenantId === ctx.tenant.id)
    const planLimit = sub
      ? (await import('@/config/plans')).getPlanById(sub.planId).activeCampaignLimit
      : 1
    if (planLimit != null && activeCount >= planLimit) {
      throw new AppError(
        "You've reached your active campaign limit. Upgrade your plan or pause an existing campaign.",
        { code: 'campaign_limit', status: 400 },
      )
    }

    campaign.status = 'active'
    campaign.activatedAt = new Date().toISOString()
    campaign.pausedAt = null
    campaign.updatedAt = campaign.activatedAt
    audit(ctx, AUDIT_ACTIONS.CAMPAIGN_RESUMED, campaign)
    recordActivity(campaign, ctx.user.id, 'resumed', 'Campaign resumed')
    return campaign
  },

  async archiveCampaign(campaignId: string): Promise<Campaign> {
    await delay()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'campaign.archive')
    const campaign = requireCampaign(ctx, campaignId)
    if (campaign.status === 'archived') return campaign
    campaign.status = 'archived'
    campaign.archivedAt = new Date().toISOString()
    campaign.updatedAt = campaign.archivedAt
    audit(ctx, AUDIT_ACTIONS.CAMPAIGN_ARCHIVED, campaign)
    recordActivity(campaign, ctx.user.id, 'archived', 'Campaign archived')
    return campaign
  },

  async restoreCampaign(campaignId: string): Promise<Campaign> {
    await delay()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'campaign.archive')
    const campaign = requireCampaign(ctx, campaignId)
    if (campaign.status !== 'archived') return campaign
    campaign.status = 'draft'
    campaign.archivedAt = null
    campaign.updatedAt = new Date().toISOString()
    audit(ctx, AUDIT_ACTIONS.CAMPAIGN_RESTORED, campaign)
    recordActivity(campaign, ctx.user.id, 'restored', 'Campaign restored to draft')
    return campaign
  },

  async duplicateCampaign(campaignId: string): Promise<Campaign> {
    await delay()
    const ctx = requireAuthContext()
    requirePermission(ctx, 'campaign.duplicate')
    const source = requireCampaign(ctx, campaignId)
    requireTenantBusiness(ctx, source.businessId, { allowArchived: false })

    return this.createCampaign({
      businessId: source.businessId,
      name: `${source.name} (Copy)`,
      description: source.description,
      naturalLanguageRequirement: source.naturalLanguageRequirement,
      targeting: structuredClone(source.targeting),
      status: 'draft',
      targetingSource: 'manual',
      priority: source.priority,
    }).then((created) => {
      audit(ctx, AUDIT_ACTIONS.CAMPAIGN_DUPLICATED, created, {
        sourceCampaignId: source.id,
      })
      recordActivity(created, ctx.user.id, 'duplicated', `Duplicated from ${source.name}`)
      return created
    })
  },
}
