import { addMonths } from './series'

/** NDC publishes the previous month's data around the 27th; treat it as public from the 28th of the next month. */
const RELEASE_DAY = '28'

/** First day the observation for `month` (YYYY-MM) can be assumed public. */
export function releaseDate(month: string): string {
  return `${addMonths(month, 1)}-${RELEASE_DAY}`
}

/** Whether the observation for `month` was already public on `asOfDate` (YYYY-MM-DD). */
export function isPublicBy(month: string, asOfDate: string): boolean {
  return releaseDate(month) <= asOfDate
}

/** Whole months from `from` to `to` (both YYYY-MM); negative if `to` is earlier. */
export function monthsBetween(from: string, to: string): number {
  const [fy, fm] = from.split('-').map(Number)
  const [ty, tm] = to.split('-').map(Number)
  return (ty - fy) * 12 + (tm - fm)
}
