import { parseCsv } from './csv'
import type { MonthPoint } from './types'

export interface DatedValue {
  date: string // YYYY-MM-DD
  value: number
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const DATE_HEADERS = new Set(['observation_date', 'DATE'])

/**
 * Parse a FRED `fredgraph.csv` download. FRED marks missing observations with "." (or leaves them empty);
 * those rows are skipped. Throws on an unexpected header so a changed format fails loudly, not silently.
 */
export function parseFredCsv(text: string, seriesId: string): DatedValue[] {
  const [header, ...body] = parseCsv(text)
  if (!header || !DATE_HEADERS.has(header[0]) || header[1] !== seriesId) {
    throw new Error(`Unexpected FRED CSV header for ${seriesId}: ${JSON.stringify(header)}`)
  }
  return body.flatMap(([date, raw]) => {
    const value = Number(raw)
    if (!DATE_RE.test(date ?? '') || raw === undefined || raw.trim() === '' || !Number.isFinite(value)) return []
    return [{ date, value }]
  })
}

/** Collapse daily / weekly / monthly observations into one value per month (mean, or the last one). */
export function toMonthly(rows: readonly DatedValue[], aggregate: 'month' | 'mean'): MonthPoint[] {
  const groups = new Map<string, number[]>()
  for (const { date, value } of rows) {
    const month = date.slice(0, 7)
    groups.set(month, [...(groups.get(month) ?? []), value])
  }
  return [...groups.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, values]) => ({
      month,
      value: aggregate === 'mean' ? values.reduce((a, b) => a + b, 0) / values.length : values[values.length - 1],
    }))
}
