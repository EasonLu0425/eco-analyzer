import { parseCsv } from './csv'
import { COMPOSITES, INDICATORS, NDC_FILES, SIGNAL_SCORE } from './config'
import type { MonthPoint } from './types'

const NDC_MONTH_RE = /^(\d{4})(\d{2})$/

/** NDC writes months as "202609"; convert to "2026-09". */
export function parseNdcMonth(code: string): string | null {
  const m = NDC_MONTH_RE.exec(code.trim())
  return m ? `${m[1]}-${m[2]}` : null
}

/** Parse one NDC CSV (first column = month, other columns = series) into points per column header. */
export function parseNdcFile(text: string): Map<string, MonthPoint[]> {
  const [header, ...body] = parseCsv(text)
  const out = new Map<string, MonthPoint[]>()
  if (!header) return out
  header.slice(1).forEach((column, offset) => {
    const col = offset + 1
    const points = body.flatMap(row => {
      const month = parseNdcMonth(row[0] ?? '')
      const raw = row[col]
      const value = Number(raw)
      if (!month || raw === undefined || raw.trim() === '' || !Number.isFinite(value)) return []
      return [{ month, value }]
    })
    out.set(column, points)
  })
  return out
}

export interface NdcExtract {
  /** Series id → points, for every configured NDC series that was found. */
  series: Map<string, MonthPoint[]>
  /** Configured series whose file or column was not in the bundle (format drift). */
  missing: string[]
}

interface WantedSeries {
  id: string
  file: string
  column: string
}

function wantedNdcSeries(): WantedSeries[] {
  const composites = COMPOSITES.map(c => ({ id: c.id, file: NDC_FILES.composite, column: c.column }))
  const score = { id: SIGNAL_SCORE.id, file: NDC_FILES.composite, column: SIGNAL_SCORE.column }
  const components = INDICATORS.flatMap(d => (d.source.kind === 'ndc' ? [{ id: d.id, file: d.source.file, column: d.source.column }] : []))
  return [...composites, score, ...components]
}

/** Pull every configured series out of the decoded NDC bundle (`file name → CSV text`). */
export function extractNdcSeries(files: Readonly<Record<string, string>>): NdcExtract {
  const parsed = new Map<string, Map<string, MonthPoint[]>>()
  const series = new Map<string, MonthPoint[]>()
  const missing: string[] = []
  for (const want of wantedNdcSeries()) {
    const text = files[want.file]
    if (text !== undefined && !parsed.has(want.file)) parsed.set(want.file, parseNdcFile(text))
    const points = parsed.get(want.file)?.get(want.column)
    if (!points || points.length === 0) missing.push(want.id)
    else series.set(want.id, points)
  }
  return { series, missing }
}
