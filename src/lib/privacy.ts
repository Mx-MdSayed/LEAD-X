/**
 * Privacy helpers for verification UI — mask sensitive fields when full value is not required.
 */
export function maskPhone(phone: string | null | undefined): string {
  if (!phone) return '—'
  const digits = phone.replace(/\D/g, '')
  if (digits.length < 4) return '****'
  const last = digits.slice(-4)
  const prefix = phone.trim().startsWith('+') ? `+${digits.slice(0, 2)}` : digits.slice(0, 2)
  return `${prefix}******${last}`
}

export function maskEmail(email: string | null | undefined): string {
  if (!email || !email.includes('@')) return '—'
  const [user, domain] = email.split('@')
  if (!user || !domain) return '—'
  const visible = user.slice(0, Math.min(2, user.length))
  return `${visible}***@${domain}`
}
