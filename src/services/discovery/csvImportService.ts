import type { LeadImportBatch, DiscoveryResult } from '@/types/discovery'
import type { RawLeadRecord } from '@/types'
import { seedData } from '@/data/seed'
import {
  delay,
  requireAuthContext,
  requirePermission,
  requireTenantBusiness,
} from '@/services/session/context'
import { leadNormalizationService } from '@/services/leads/leadNormalizationService'
import { leadDeduplicationService } from '@/services/leads/leadDeduplicationService'
import { leadSourceService } from './leadSourceService'
import { leadIdentityService } from './leadIdentityService'

const REQUIRED_HEADERS = ['business_name']
const MAX_ROWS = 5000
const MAX_FILE_CHARS = 2_000_000

function parseCsv(text: string): { headers: string[]; rows: string[][] } {
  const lines = text
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .filter((l) => l.trim().length > 0)
  if (!lines.length) return { headers: [], rows: [] }
  const split = (line: string) => {
    const cells: string[] = []
    let cur = ''
    let inQuotes = false
    for (let i = 0; i < line.length; i++) {
      const ch = line[i]!
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"'
          i++
        } else inQuotes = !inQuotes
      } else if (ch === ',' && !inQuotes) {
        cells.push(cur.trim())
        cur = ''
      } else cur += ch
    }
    cells.push(cur.trim())
    return cells
  }
  const headers = split(lines[0]!).map((h) => h.toLowerCase().replace(/\s+/g, '_'))
  const rows = lines.slice(1).map(split)
  return { headers, rows }
}

function cell(headers: string[], row: string[], name: string): string | null {
  const idx = headers.indexOf(name)
  if (idx < 0) return null
  const v = row[idx]?.trim()
  return v ? v : null
}

function toDiscoveryResult(
  raw: RawLeadRecord,
  batchId: string,
  loc: { rawLocation: string | null; normalizedLocation: string | null },
): DiscoveryResult {
  return {
    provider: 'USER_IMPORT',
    sourceId: batchId,
    externalId: raw.externalId,
    businessName: raw.businessName,
    contactName: null,
    phone: raw.phone,
    email: raw.email,
    website: raw.website,
    address: raw.address,
    city: raw.city,
    state: raw.state,
    country: raw.country,
    industry: raw.industry,
    businessType: raw.businessType,
    description: raw.description,
    sourceUrl: null,
    rawLocation: loc.rawLocation,
    normalizedLocation: loc.normalizedLocation,
    rawMetadata: raw.rawMetadata,
    discoveredAt: new Date().toISOString(),
    discoveryMatchScore: null,
    isMock: false,
  }
}

/**
 * CSV import as USER_IMPORT discovery source.
 * Does not mark imported records as verified.
 * Does not execute uploaded files.
 */
export const csvImportService = {
  async validateAndParse(input: {
    fileName: string
    content: string
  }): Promise<{ headers: string[]; rows: string[][]; errors: string[] }> {
    const errors: string[] = []
    if (!input.fileName.toLowerCase().endsWith('.csv')) {
      errors.push('Only CSV files are supported.')
    }
    if (input.content.length > MAX_FILE_CHARS) {
      errors.push('File is too large.')
    }
    if (/<script|javascript:|data:text\/html/i.test(input.content.slice(0, 2000))) {
      errors.push('File content looks unsafe and was rejected.')
    }
    const { headers, rows } = parseCsv(input.content)
    if (!headers.length) errors.push('Missing header row.')
    for (const req of REQUIRED_HEADERS) {
      if (!headers.includes(req)) errors.push(`Missing required column: ${req}`)
    }
    if (rows.length > MAX_ROWS) errors.push(`Too many rows (max ${MAX_ROWS}).`)
    return { headers, rows, errors }
  },

  async importCsv(input: {
    businessId: string
    campaignId?: string | null
    fileName: string
    content: string
  }): Promise<LeadImportBatch> {
    await delay(30)
    const ctx = requireAuthContext()
    requirePermission(ctx, 'lead.discover')
    requireTenantBusiness(ctx, input.businessId)

    if (!seedData.leadImportBatches) seedData.leadImportBatches = []

    const { headers, rows, errors } = await this.validateAndParse({
      fileName: input.fileName,
      content: input.content,
    })
    const now = new Date().toISOString()
    const batch: LeadImportBatch = {
      id: `lib_${crypto.randomUUID()}`,
      tenantId: ctx.tenant.id,
      businessId: input.businessId,
      campaignId: input.campaignId ?? null,
      fileName: input.fileName,
      totalRows: rows.length,
      processedRows: 0,
      importedRows: 0,
      duplicateRows: 0,
      rejectedRows: 0,
      status: 'running',
      errorMessage: null,
      createdAt: now,
      updatedAt: now,
    }
    seedData.leadImportBatches.unshift(batch)

    if (errors.length) {
      batch.status = 'failed'
      batch.errorMessage = errors.join(' ')
      batch.updatedAt = new Date().toISOString()
      return batch
    }

    const existing = seedData.leads.filter(
      (l) => l.tenantId === ctx.tenant.id && l.businessId === input.businessId,
    )
    const fallbackCampaignId =
      input.campaignId ??
      seedData.campaigns.find((c) => c.businessId === input.businessId)?.id ??
      null

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i]!
      batch.processedRows += 1
      const businessName = cell(headers, row, 'business_name')
      if (!businessName) {
        batch.rejectedRows += 1
        continue
      }

      const locParts = leadIdentityService.normalizeLocation(
        [cell(headers, row, 'city'), cell(headers, row, 'state'), cell(headers, row, 'country')]
          .filter(Boolean)
          .join(', ') || cell(headers, row, 'address'),
      )

      let raw: RawLeadRecord = {
        externalId: `import_${batch.id}_row_${i + 1}`,
        source: 'USER_IMPORT',
        businessName,
        businessType: cell(headers, row, 'business_type'),
        industry: cell(headers, row, 'industry'),
        description: null,
        website: cell(headers, row, 'website'),
        phone: cell(headers, row, 'phone'),
        email: cell(headers, row, 'email'),
        address: cell(headers, row, 'address'),
        city: cell(headers, row, 'city'),
        state: cell(headers, row, 'state'),
        country: cell(headers, row, 'country'),
        postalCode: null,
        latitude: null,
        longitude: null,
        sourceUrl: null,
        categories: [],
        rawMetadata: {
          importBatchId: batch.id,
          rowNumber: i + 1,
          fileName: input.fileName,
          rawLocation: locParts.rawLocation,
          normalizedLocation: locParts.normalizedLocation,
        },
        isMock: false,
      }

      raw = leadNormalizationService.normalizeRaw(raw)
      if (!leadNormalizationService.isBasicallyValid(raw)) {
        batch.rejectedRows += 1
        continue
      }

      const discoveryResult = toDiscoveryResult(raw, batch.id, locParts)
      const dup = leadDeduplicationService.findMatch(raw, existing)
      if (dup && dup.matchType === 'exact') {
        batch.duplicateRows += 1
        const lead = existing.find((l) => l.id === dup.existingLeadId)
        if (lead) {
          await leadSourceService.attachSource({
            leadId: lead.id,
            businessId: input.businessId,
            result: discoveryResult,
          })
          const merged = leadSourceService.mergeFieldsPreferStronger(lead, raw)
          lead.phone = merged.phone
          lead.email = merged.email
          lead.website = merged.website
          lead.address = merged.address
        }
        continue
      }

      if (!fallbackCampaignId) {
        batch.rejectedRows += 1
        continue
      }

      const leadId = `lead_${crypto.randomUUID()}`
      const createdAt = new Date().toISOString()
      const lead = {
        id: leadId,
        tenantId: ctx.tenant.id,
        businessId: input.businessId,
        campaignId: fallbackCampaignId,
        companyName: raw.businessName,
        businessName: raw.businessName,
        contactName: null as string | null,
        description: null as string | null,
        email: raw.email,
        phone: raw.phone,
        website: raw.website,
        industry: raw.industry,
        businessType: raw.businessType,
        address: raw.address,
        city: raw.city,
        state: raw.state,
        country: raw.country,
        postalCode: null as string | null,
        latitude: null as number | null,
        longitude: null as number | null,
        status: 'discovered' as const,
        verificationStatus: 'pending' as const,
        sourceRef: raw.externalId,
        sourceProvider: 'USER_IMPORT',
        sourceRecordId: raw.externalId,
        sourceUrl: null as string | null,
        relevanceScore: null as number | null,
        intentScore: null as number | null,
        qualityScore: null as number | null,
        qualityClassification: null,
        qualificationStatus: null,
        isSaved: false,
        followUpAt: null as string | null,
        deliveredAt: null as string | null,
        deliveryStatus: 'pending' as const,
        isMock: false,
        discoveryJobId: null as string | null,
        createdAt,
        updatedAt: createdAt,
      }
      seedData.leads.unshift(lead as unknown as (typeof seedData.leads)[number])
      existing.unshift(seedData.leads[0]!)
      batch.importedRows += 1

      await leadSourceService.attachSource({
        leadId,
        businessId: input.businessId,
        result: discoveryResult,
      })
    }

    batch.status =
      batch.rejectedRows && batch.importedRows
        ? 'partial'
        : batch.importedRows || batch.duplicateRows
          ? 'completed'
          : 'failed'
    if (!batch.importedRows && !batch.duplicateRows) {
      batch.errorMessage = 'No rows imported.'
    }
    batch.updatedAt = new Date().toISOString()
    return batch
  },

  async listBatches(businessId?: string): Promise<LeadImportBatch[]> {
    await delay(10)
    const ctx = requireAuthContext()
    requirePermission(ctx, 'lead.view')
    return (seedData.leadImportBatches ?? []).filter(
      (b) => b.tenantId === ctx.tenant.id && (!businessId || b.businessId === businessId),
    )
  },
}
