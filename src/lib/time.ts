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
  return new Date(local.getTime() - offset)
}

/** Monday 00:00 Los Angeles time for the week `at` falls in. */
export function startOfWeek(at = new Date()): Date {
  const day = startOfDay(at)
  const local = new Date(day.getTime() + tzOffset(day))
  const sinceMonday = (local.getUTCDay() + 6) % 7
  return startOfDay(new Date(day.getTime() - sinceMonday * 86_400_000 + 12 * 3_600_000))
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
