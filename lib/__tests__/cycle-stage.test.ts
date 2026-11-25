import { describe, it, expect } from 'vitest'
import { stageForwardReturns } from '@/lib/cycle/backtest'
import { buildCycleView } from '@/lib/cycle/load'
import { addMonths } from '@/lib/cycle/series'
import { classifyStage, currentStage, stageSeries } from '@/lib/cycle/stage'
import type { MonthPoint } from '@/lib/cycle/types'

const series = (start: string, values: number[]): MonthPoint[] =>
  values.map((value, i) => ({ month: addMonths(start, i), value }))

describe('classifyStage', () => {
  it('combines level vs. trend with 3-month momentum', () => {
    expect(classifyStage(95, 1)).toBe('recovery')
    expect(classifyStage(105, 1)).toBe('expansion')
    expect(classifyStage(105, -1)).toBe('slowdown')
    expect(classifyStage(95, -1)).toBe('contraction')
  })

  it('treats exactly-at-trend and flat momentum as the stronger side', () => {
    expect(classifyStage(100, 0)).toBe('expansion')
    expect(classifyStage(99.9, 0)).toBe('recovery')
  })
})

describe('stageSeries / currentStage', () => {
  const leading = series('2026-01', [98, 99, 100, 101, 100, 99, 98])

  it('starts three months in and tracks each month', () => {
    expect(stageSeries(leading).map(s => [s.month, s.stage])).toEqual([
      ['2026-04', 'expansion'],
      ['2026-05', 'expansion'],
      ['2026-06', 'contraction'],
      ['2026-07', 'contraction'],
    ])
  })

  it('counts consecutive months in the current stage', () => {
    expect(currentStage(leading)).toMatchObject({ stage: 'contraction', monthsInStage: 2, month: '2026-07' })
  })

  it('returns null without enough history', () => {
    expect(currentStage(series('2026-01', [100, 101]))).toBeNull()
    expect(currentStage([])).toBeNull()
  })
})

describe('stageForwardReturns', () => {
  const stages = [{ month: '2026-01', stage: 'expansion' as const, level: 101, momentum: 1 }]
  const prices = [
    { date: '2026-02-27', close: 99 },
    { date: '2026-03-02', close: 100 }, // first close on/after the 02-28 release-day entry
    { date: '2026-05-28', close: 110 },
  ]

  it('enters after the data was public and measures forward returns', () => {
    const rows = stageForwardReturns(stages, prices)
    const expansion = rows.find(r => r.stage === 'expansion')
    expect(expansion?.months).toBe(1)
    expect(expansion?.horizons[3]).toEqual({ n: 1, avgReturn: expect.closeTo(0.1, 6), hitRate: 1 })
  })

  it('leaves horizons empty when they extend beyond the last price', () => {
    const expansion = stageForwardReturns(stages, prices).find(r => r.stage === 'expansion')
    expect(expansion?.horizons[6]).toBeNull()
    expect(expansion?.horizons[12]).toBeNull()
  })

  it('skips months whose entry date precedes the price history', () => {
    const early = [{ month: '2020-01', stage: 'recovery' as const, level: 99, momentum: 1 }]
    expect(stageForwardReturns(early, prices).every(r => r.months === 0)).toBe(true)
  })

  it('always includes an unconditional baseline row', () => {
    expect(stageForwardReturns(stages, prices).at(-1)?.stage).toBe('all')
  })
})

describe('buildCycleView', () => {
  it('reports no data when nothing has been fetched', () => {
    const view = buildCycleView(() => [], [])
    expect(view.hasData).toBe(false)
    expect(view.stage).toBeNull()
    expect(view.signal).toBeNull()
    expect(view.market).toBeNull()
    expect(view.sections.map(s => s.category)).toEqual(['leading', 'coincident', 'lagging'])
  })

  it('builds the stage, signal band and market drawdown from stored series', () => {
    const read = (id: string): MonthPoint[] => {
      if (id === 'tw-leading') return series('2026-01', [98, 99, 100, 101])
      if (id === 'tw-signal-score') return [{ month: '2026-04', value: 41 }]
      return []
    }
    const prices = [{ date: '2026-10-07', close: 200 }, { date: '2026-11-25', close: 150 }]
    const view = buildCycleView(read, prices)
    expect(view.hasData).toBe(true)
    expect(view.stage?.stage).toBe('expansion')
    expect(view.signal).toMatchObject({ score: 41, label: '紅燈' })
    expect(view.market?.drawdownPct).toBeCloseTo(-25, 6)
    expect(view.latestTwMonth).toBe('2026-04')
  })
})
