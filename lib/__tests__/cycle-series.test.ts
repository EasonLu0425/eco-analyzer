import { describe, it, expect } from 'vitest'
import { addMonths, changeOver, lastMonths, trendTone, yearOverYear } from '@/lib/cycle/series'
import type { MonthPoint } from '@/lib/cycle/types'

const series = (start: string, values: number[]): MonthPoint[] =>
  values.map((value, i) => ({ month: addMonths(start, i), value }))

describe('addMonths', () => {
  it('crosses year boundaries in both directions', () => {
    expect(addMonths('2026-11', 3)).toBe('2027-02')
    expect(addMonths('2026-01', -1)).toBe('2025-12')
    expect(addMonths('2026-06', -18)).toBe('2024-12')
    expect(addMonths('2026-06', 0)).toBe('2026-06')
  })
})

describe('yearOverYear', () => {
  it('computes % change vs. the same month a year earlier', () => {
    const points = series('2025-01', [100, ...Array(11).fill(100), 110, 121])
    const yoy = yearOverYear(points)
    expect(yoy).toHaveLength(2)
    expect(yoy[0]).toEqual({ month: '2026-01', value: expect.closeTo(10, 6) })
    expect(yoy[1]).toEqual({ month: '2026-02', value: expect.closeTo(21, 6) })
  })

  it('drops months with no usable prior-year value', () => {
    expect(yearOverYear(series('2026-01', [1, 2, 3]))).toEqual([])
    expect(yearOverYear([{ month: '2025-01', value: 0 }, { month: '2026-01', value: 5 }])).toEqual([])
  })
})

describe('changeOver', () => {
  it('compares the latest point with the one N months earlier', () => {
    expect(changeOver(series('2026-01', [1, 2, 4, 7]), 3)).toBe(6)
  })

  it('returns null when history is too short or empty', () => {
    expect(changeOver(series('2026-01', [1, 2]), 3)).toBeNull()
    expect(changeOver([], 3)).toBeNull()
  })
})

describe('trendTone', () => {
  const rising = series('2026-01', [10, 11, 12, 13, 14, 15])
  const falling = series('2026-01', [15, 14, 13, 12, 11, 10])

  it('maps direction through whether rising is bullish', () => {
    expect(trendTone(rising, true)).toBe('bullish')
    expect(trendTone(rising, false)).toBe('bearish')
    expect(trendTone(falling, true)).toBe('bearish')
    expect(trendTone(falling, false)).toBe('bullish')
  })

  it('is flat when the move is negligible relative to the series volatility', () => {
    const noisy = series('2026-01', [10, 20, 10, 20, 10, 10.1])
    expect(trendTone(noisy, true)).toBe('flat')
  })

  it('is flat without enough history', () => {
    expect(trendTone(series('2026-01', [1, 2]), true)).toBe('flat')
  })
})

describe('lastMonths', () => {
  it('returns the newest N points without mutating the input', () => {
    const input = series('2026-01', [1, 2, 3, 4])
    expect(lastMonths(input, 2).map(p => p.value)).toEqual([3, 4])
    expect(input).toHaveLength(4)
  })
})
