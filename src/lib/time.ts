const TZ = 'America/Los_Angeles'

/** Offset of TZ from UTC at `at`, in ms (negative west of UTC). */
function tzOffset(at: Date): number {
  const local = new Date(at.toLocaleString('en-US', { timeZone: TZ }))
  const utc = new Date(at.toLocaleString('en-US', { timeZone: 'UTC' }))
  return local.getTime() - utc.getTime()
}

/** Midnight in Los Angeles at the start of the day `at` falls on, as a UTC instant. */
export function startOfDay(at = new Date()): Date {
  const offset = tzOffset(at)
  const local = new Date(at.getTime() + offset)
  local.setUTCHours(0, 0, 0, 0)
  // On a DST-switch day midnight has a different offset from `at`; correct with midnight's own.
  const guess = new Date(local.getTime() - offset)
  return new Date(local.getTime() - tzOffset(guess))
}

/** Monday 00:00 Los Angeles time for the week `at` falls in. */
export function startOfWeek(at = new Date()): Date {
  const day = startOfDay(at)
  const local = new Date(day.getTime() + tzOffset(day))
  const sinceMonday = (local.getUTCDay() + 6) % 7
  return startOfDay(new Date(day.getTime() - sinceMonday * 86_400_000 + 12 * 3_600_000))
}

/** Year, month (0-based) and day of `at` on the Los Angeles calendar. */
function laDate(at: Date): { y: number; m: number; d: number } {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { timeZone: TZ, year: 'numeric', month: 'numeric', day: 'numeric' })
      .formatToParts(at)
      .map((p) => [p.type, p.value]),
  )
  return { y: Number(parts.year), m: Number(parts.month) - 1, d: Number(parts.day) }
}

/** Midnight Los Angeles time on the given LA calendar date (month may over/underflow). */
function laMidnight(y: number, m: number, d: number): Date {
  // 20:00 UTC is midday in LA, so this lands on the right LA day whatever the DST offset.
  return startOfDay(new Date(Date.UTC(y, m, d, 20)))
}

/** Next Monday 00:00 Los Angeles time. */
export function endOfWeek(at = new Date()): Date {
  return startOfWeek(new Date(startOfWeek(at).getTime() + 7.5 * 86_400_000))
}

/**
 * The monthly billing cycle that `at` falls in, restarting at midnight LA time on
 * `startDay` (1–28) of each month.
 */
export function billingCycle(startDay: number, at = new Date()): { from: Date; to: Date } {
  const { y, m, d } = laDate(at)
  const month = d >= startDay ? m : m - 1
  return { from: laMidnight(y, month, startDay), to: laMidnight(y, month + 1, startDay) }
}

export type RangeKey = 'week' | 'last_week' | '30d' | 'all'

export function resolveRange(key: string | null): { from: Date; to: Date; label: string; key: RangeKey } {
  const now = new Date()
  switch (key) {
    case 'last_week': {
      const to = startOfWeek(now)
      return { from: startOfWeek(new Date(to.getTime() - 86_400_000)), to, label: 'Last week', key: 'last_week' }
    }
    case '30d':
      return { from: new Date(now.getTime() - 30 * 86_400_000), to: now, label: 'Last 30 days', key: '30d' }
    case 'all':
      return { from: new Date('2020-01-01'), to: now, label: 'All time', key: 'all' }
    default:
      return { from: startOfWeek(now), to: now, label: 'This week', key: 'week' }
  }
}
