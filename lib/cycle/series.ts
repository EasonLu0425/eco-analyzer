import type { MonthPoint, Tone } from './types'

const MONTHS_PER_YEAR = 12
const TONE_WINDOW_MONTHS = 60
/** A 3-month move smaller than this fraction of the series' own volatility is treated as "flat". */
const FLAT_STDEV_FRACTION = 0.1
export const TONE_LOOKBACK_MONTHS = 3

/** Shift a YYYY-MM month by `delta` months (negative goes back). */
export function addMonths(month: string, delta: number): string {
  const [year, mon] = month.split('-').map(Number)
  const total = year * MONTHS_PER_YEAR + (mon - 1) + delta
  const y = Math.floor(total / MONTHS_PER_YEAR)
  const m = (total % MONTHS_PER_YEAR) + 1
  return `${y}-${String(m).padStart(2, '0')}`
}

/** Year-over-year % change; months without a positive same-month-last-year value are dropped. */
export function yearOverYear(points: readonly MonthPoint[]): MonthPoint[] {
  const byMonth = new Map(points.map(p => [p.month, p.value]))
  return points.flatMap(p => {
    const prior = byMonth.get(addMonths(p.month, -MONTHS_PER_YEAR))
    if (prior === undefined || prior <= 0) return []
    return [{ month: p.month, value: (p.value / prior - 1) * 100 }]
  })
}

/** Change between the latest point and the point `months` earlier; null if either is missing. */
export function changeOver(points: readonly MonthPoint[], months: number): number | null {
  const last = points.at(-1)
  if (!last) return null
  const target = addMonths(last.month, -months)
  const prior = points.find(p => p.month === target)
  return prior ? last.value - prior.value : null
}

function stdev(values: readonly number[]): number {
  if (values.length < 2) return 0
  const mean = values.reduce((a, b) => a + b, 0) / values.length
  const variance = values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length
  return Math.sqrt(variance)
}

/** Whether the latest 3-month move is good or bad news for stocks, given what a rise means. */
export function trendTone(points: readonly MonthPoint[], risingIsBullish: boolean): Tone {
  const delta = changeOver(points, TONE_LOOKBACK_MONTHS)
  if (delta === null) return 'flat'
  const spread = stdev(points.slice(-TONE_WINDOW_MONTHS).map(p => p.value))
  if (Math.abs(delta) <= spread * FLAT_STDEV_FRACTION) return 'flat'
  return delta > 0 === risingIsBullish ? 'bullish' : 'bearish'
}

/** Newest `count` months, oldest first. */
export function lastMonths(points: readonly MonthPoint[], count: number): MonthPoint[] {
  return points.slice(-count)
}
