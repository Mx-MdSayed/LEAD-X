/**
 * Configurable business types — users may also choose OTHER with custom description.
 */

export const BUSINESS_TYPE_OPTIONS = [
  { value: 'REAL_ESTATE', label: 'Real Estate' },
  { value: 'PRODUCT_SALES', label: 'Product Sales' },
  { value: 'SERVICE_BUSINESS', label: 'Service Business' },
  { value: 'DISTRIBUTOR', label: 'Distributor' },
  { value: 'SUPER_STOCKIST', label: 'Super Stockist' },
  { value: 'DIRECT_SALES', label: 'Direct Sales' },
  { value: 'WHOLESALE', label: 'Wholesale' },
  { value: 'RETAIL', label: 'Retail' },
  { value: 'MANUFACTURER', label: 'Manufacturer' },
  { value: 'AGENCY', label: 'Agency' },
  { value: 'CONSULTING', label: 'Consulting' },
  { value: 'EDUCATION', label: 'Education' },
  { value: 'HEALTHCARE', label: 'Healthcare' },
  { value: 'TRAVEL', label: 'Travel' },
  { value: 'HOSPITALITY', label: 'Hospitality' },
  { value: 'CONSTRUCTION', label: 'Construction' },
  { value: 'OTHER', label: 'Other' },
] as const

export type BusinessTypeCode = (typeof BUSINESS_TYPE_OPTIONS)[number]['value']

export function isKnownBusinessType(value: string): boolean {
  return BUSINESS_TYPE_OPTIONS.some((o) => o.value === value)
}
