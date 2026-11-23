import { describe, expect, it } from 'vitest'
import type { PriceRecord } from '@/types'
import { buildChartGeometry, type ChartSize } from '../price-chart'

const SIZE: ChartSize = { width: 100, height: 50, padX: 10, padY: 5 }

function rec(date: string, close: number): PriceRecord {
  return { date, open: close, high: close, low: close, close, volume: 0 }
}

describe('buildChartGeometry', () => {
  it('returns null for empty input', () => {
    expect(buildChartGeometry([], SIZE)).toBeNull()
  })

  it('maps first/last points to the padded x edges and min/max to the padded y edges', () => {
    const geo = buildChartGeometry([rec('d1', 10), rec('d2', 20), rec('d3', 15)], SIZE)!
    expect(geo.points[0].x).toBe(10)
    expect(geo.points[2].x).toBe(90)
    // highest close → top padding, lowest close → bottom padding
    expect(geo.points[1].y).toBe(5)
    expect(geo.points[0].y).toBe(45)
    expect(geo.min).toBe(10)
    expect(geo.max).toBe(20)
  })

  it('computes first→last percentage change', () => {
    const geo = buildChartGeometry([rec('d1', 100), rec('d2', 110)], SIZE)!
    expect(geo.changePct).toBeCloseTo(10, 6)
  })

  it('centers a flat series vertically', () => {
    const geo = buildChartGeometry([rec('d1', 50), rec('d2', 50), rec('d3', 50)], SIZE)!
    expect(geo.points.every(p => p.y === 25)).toBe(true)
    expect(geo.changePct).toBe(0)
  })

  it('handles a single point without NaN and reports no change', () => {
    const geo = buildChartGeometry([rec('d1', 42)], SIZE)!
    expect(geo.points).toHaveLength(1)
    expect(Number.isFinite(geo.points[0].x)).toBe(true)
    expect(Number.isFinite(geo.points[0].y)).toBe(true)
    expect(geo.changePct).toBeNull()
  })

  it('builds a closed area path anchored to the chart bottom', () => {
    const geo = buildChartGeometry([rec('d1', 1), rec('d2', 2)], SIZE)!
    expect(geo.linePath.startsWith('M')).toBe(true)
    expect(geo.areaPath.endsWith('Z')).toBe(true)
    expect(geo.areaPath).toContain(`${SIZE.height}`)
  })
})
