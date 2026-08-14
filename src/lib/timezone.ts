/**
 * Timezone helpers using IANA zones.
 * Prefer Intl — do not store abbreviations like "IST" alone.
 */

export function isValidIanaTimezone(tz: string): boolean {
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz })
    return true
  } catch {
    return false
  }
}

/** Returns YYYY-MM-DD for an instant in the given IANA timezone. */
export function dateKeyInTimezone(iso: string | Date, timeZone: string): string {
  const d = typeof iso === 'string' ? new Date(iso) : iso
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(d)
  const y = parts.find((p) => p.type === 'year')?.value ?? '1970'
  const m = parts.find((p) => p.type === 'month')?.value ?? '01'
  const day = parts.find((p) => p.type === 'day')?.value ?? '01'
  return `${y}-${m}-${day}`
}

export function isSameTimezoneDay(
  iso: string,
  timeZone: string,
  now: Date = new Date(),
): boolean {
  return dateKeyInTimezone(iso, timeZone) === dateKeyInTimezone(now, timeZone)
}

/**
 * Compute next run instant for HH:mm in IANA timezone.
 * Uses iterative UTC search (accurate enough for V1 scheduling).
 */
export function calculateNextRunAt(input: {
  timezone: string
  preferredRunTime: string
  daysOfWeek?: number[]
  from?: Date
  frequency?: 'manual' | 'daily' | 'weekly' | 'custom'
}): string | null {
  if (input.frequency === 'manual') return null
  const tz = isValidIanaTimezone(input.timezone) ? input.timezone : 'Asia/Kolkata'
  const [hhRaw, mmRaw] = input.preferredRunTime.split(':')
  const hh = Number(hhRaw)
  const mm = Number(mmRaw)
  if (!Number.isFinite(hh) || !Number.isFinite(mm) || hh < 0 || hh > 23 || mm < 0 || mm > 59) {
    return null
  }

  const from = input.from ?? new Date()
  const allowedDays =
    input.daysOfWeek && input.daysOfWeek.length > 0 ? new Set(input.daysOfWeek) : null

  // Search up to 8 days ahead in 1-minute steps is too heavy; use day iteration
  for (let dayOffset = 0; dayOffset < 14; dayOffset += 1) {
    const probe = new Date(from.getTime() + dayOffset * 24 * 60 * 60 * 1000)
    const weekday = weekdayInTimezone(probe, tz)
    if (allowedDays && !allowedDays.has(weekday)) continue

    const candidate = zonedTimeToUtc(
      {
        year: Number(dateKeyInTimezone(probe, tz).slice(0, 4)),
        month: Number(dateKeyInTimezone(probe, tz).slice(5, 7)),
        day: Number(dateKeyInTimezone(probe, tz).slice(8, 10)),
        hour: hh,
        minute: mm,
      },
      tz,
    )
    if (!candidate) continue
    if (candidate.getTime() > from.getTime() + 30_000) {
      // weekly: only first matching weekday after from
      if (input.frequency === 'weekly' && dayOffset === 0 && candidate <= from) continue
      return candidate.toISOString()
    }
  }
  return null
}

function weekdayInTimezone(date: Date, timeZone: string): number {
  const wd = new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'short' }).format(date)
  const map: Record<string, number> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
  }
  return map[wd] ?? 0
}

/**
 * Approximate conversion of local wall-clock in a timezone to UTC Date.
 */
function zonedTimeToUtc(
  parts: { year: number; month: number; day: number; hour: number; minute: number },
  timeZone: string,
): Date | null {
  const utcGuess = new Date(
    Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, 0),
  )
  // Adjust by difference between desired local and actual local of guess
  for (let i = 0; i < 3; i += 1) {
    const local = getLocalParts(utcGuess, timeZone)
    const desiredAsUtc = Date.UTC(
      parts.year,
      parts.month - 1,
      parts.day,
      parts.hour,
      parts.minute,
      0,
    )
    const actualAsUtc = Date.UTC(
      local.year,
      local.month - 1,
      local.day,
      local.hour,
      local.minute,
      0,
    )
    const delta = desiredAsUtc - actualAsUtc
    if (Math.abs(delta) < 1000) break
    utcGuess.setTime(utcGuess.getTime() + delta)
  }
  return utcGuess
}

function getLocalParts(date: Date, timeZone: string) {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  })
  const parts = fmt.formatToParts(date)
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0)
  return {
    year: get('year'),
    month: get('month'),
    day: get('day'),
    hour: get('hour'),
    minute: get('minute'),
  }
}
