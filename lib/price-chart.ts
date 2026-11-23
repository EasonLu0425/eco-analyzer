import type { PriceRecord } from '@/types'

/** Number of most recent trading days shown in the dashboard price chart. */
export const PRICE_CHART_DAYS = 5

export interface ChartPoint {
  x: number
  y: number
  date: string
  close: number
}

export interface ChartGeometry {
  points: ChartPoint[]
  linePath: string
  areaPath: string
  min: number
  max: number
  /** % change from first to last close in the series; null if fewer than 2 points. */
  changePct: number | null
}

export interface ChartSize {
  width: number
  height: number
  padX: number
  padY: number
}

/** % change from the first to the last close; null if fewer than 2 bars or a zero base. */
export function seriesChangePct(records: readonly PriceRecord[]): number | null {
  if (records.length < 2) return null
  const base = records[0].close
  if (base === 0) return null
  return ((records[records.length - 1].close - base) / base) * 100
}

/**
 * Pure geometry for a close-price line chart. Y axis is padded to the series
 * min/max, so a flat series renders as a centered horizontal line.
 */
export function buildChartGeometry(
  records: readonly PriceRecord[],
  size: ChartSize,
): ChartGeometry | null {
  if (records.length === 0) return null

  const closes = records.map(r => r.close)
  const min = Math.min(...closes)
  const max = Math.max(...closes)
  const range = max - min
  const innerW = size.width - size.padX * 2
  const innerH = size.height - size.padY * 2
  const lastIndex = records.length - 1

  const points: ChartPoint[] = records.map((r, i) => ({
    x: size.padX + (lastIndex === 0 ? innerW / 2 : (i / lastIndex) * innerW),
    y: size.padY + (range === 0 ? innerH / 2 : (1 - (r.close - min) / range) * innerH),
    date: r.date,
    close: r.close,
  }))

  const linePath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`)
    .join(' ')
  const first = points[0]
  const last = points[lastIndex]
  const areaPath = `${linePath} L${last.x.toFixed(1)},${size.height} L${first.x.toFixed(1)},${size.height} Z`

  return { points, linePath, areaPath, min, max, changePct: seriesChangePct(records) }
}
