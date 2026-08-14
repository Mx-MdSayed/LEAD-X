import type { RawLeadRecord } from '@/types'

function emptyToNull(value: string | null | undefined): string | null {
  if (value == null) return null
  const trimmed = value.trim()
  return trimmed.length ? trimmed : null
}

function normalizeEmail(email: string | null): string | null {
  const v = emptyToNull(email)
  if (!v) return null
  if (!v.includes('@') || v.includes(' ')) return null
  return v.toLowerCase()
}

function normalizePhone(phone: string | null): string | null {
  const v = emptyToNull(phone)
  if (!v) return null
  // Keep a readable E.164-ish form when possible; strip junk without inventing digits
  const cleaned = v.replace(/[^\d+]/g, '')
  if (cleaned.replace(/\D/g, '').length < 7) return null
  return cleaned
}

function normalizeWebsite(website: string | null): string | null {
  const v = emptyToNull(website)
  if (!v) return null
  let url = v.toLowerCase()
  if (url.startsWith('www.')) url = `https://${url}`
  if (!/^https?:\/\//.test(url)) url = `https://${url}`
  try {
    const parsed = new URL(url)
    if (!parsed.hostname.includes('.')) return null
    return `${parsed.protocol}//${parsed.host}${parsed.pathname}`.replace(/\/$/, '')
  } catch {
    return null
  }
}

function normalizeBusinessName(name: string): string {
  return name
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/\b(pvt\.?|private|ltd\.?|limited|llc|inc\.?)\b/gi, (m) => m.toUpperCase())
}

const STATE_ALIASES: Record<string, string> = {
  wb: 'West Bengal',
  'w.b.': 'West Bengal',
  'west bengal': 'West Bengal',
  mh: 'Maharashtra',
  maharashtra: 'Maharashtra',
}

const COUNTRY_ALIASES: Record<string, string> = {
  in: 'India',
  ind: 'India',
  india: 'India',
  usa: 'United States',
  us: 'United States',
}

function normalizePlace(value: string | null, map: Record<string, string>): string | null {
  const v = emptyToNull(value)
  if (!v) return null
  return map[v.toLowerCase()] ?? v.replace(/\s+/g, ' ')
}

/**
 * leadNormalizationService — standardizes provider records without inventing data.
 */
export const leadNormalizationService = {
  normalizeRaw(raw: RawLeadRecord): RawLeadRecord {
    return {
      ...raw,
      businessName: normalizeBusinessName(raw.businessName),
      businessType: emptyToNull(raw.businessType),
      industry: emptyToNull(raw.industry),
      description: emptyToNull(raw.description),
      website: normalizeWebsite(raw.website),
      phone: normalizePhone(raw.phone),
      email: normalizeEmail(raw.email),
      address: emptyToNull(raw.address),
      city: emptyToNull(raw.city),
      state: normalizePlace(raw.state, STATE_ALIASES),
      country: normalizePlace(raw.country, COUNTRY_ALIASES),
      postalCode: emptyToNull(raw.postalCode),
      sourceUrl: emptyToNull(raw.sourceUrl),
      categories: (raw.categories ?? []).map((c) => c.trim()).filter(Boolean),
    }
  },

  /** Basic validation — require a business name; other fields may be null. */
  isBasicallyValid(raw: RawLeadRecord): boolean {
    return Boolean(raw.businessName?.trim())
  },

  extractDomain(website: string | null): string | null {
    const normalized = normalizeWebsite(website)
    if (!normalized) return null
    try {
      return new URL(normalized).hostname.replace(/^www\./, '')
    } catch {
      return null
    }
  },

  normalizePhoneKey(phone: string | null): string | null {
    const p = normalizePhone(phone)
    if (!p) return null
    return p.replace(/\D/g, '')
  },

  normalizeEmailKey(email: string | null): string | null {
    return normalizeEmail(email)
  },

  normalizeNameKey(name: string): string {
    return name
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, '')
      .replace(/\b(pvt|private|ltd|limited|llc|inc|co|company)\b/g, '')
      .replace(/\s+/g, ' ')
      .trim()
  },
}
