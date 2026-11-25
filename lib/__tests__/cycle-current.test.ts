import { describe, it, expect } from 'vitest'
import Database from 'better-sqlite3'
import { runMigrations } from '@/lib/db'
import { buildCycleSnapshot, getCycleSnapshot, MAX_CYCLE_AGE_MONTHS } from '@/lib/cycle/current'
import { isPublicBy, monthsBetween, releaseDate } from '@/lib/cycle/release'
import { addMonths } from '@/lib/cycle/series'
import { seriesName } from '@/lib/cycle/config'
import { upsertSeries } from '@/lib/macro-store'
import type { MonthPoint } from '@/lib/cycle/types'

const series = (start: string, values: number[]): MonthPoint[] =>
  values.map((value, i) => ({ month: addMonths(start, i), value }))

describe('release timing', () => {
  it('treats a month as public from the 28th of the following month', () => {
    expect(releaseDate('2026-09')).toBe('2026-10-28')
    expect(isPublicBy('2026-09', '2026-10-27')).toBe(false)
    expect(isPublicBy('2026-09', '2026-10-28')).toBe(true)
  })

  it('counts whole months between YYYY-MM values', () => {
    expect(monthsBetween('2026-09', '2026-11')).toBe(2)
    expect(monthsBetween('2025-12', '2026-02')).toBe(2)
    expect(monthsBetween('2026-11', '2026-09')).toBe(-2)
  })
})

describe('buildCycleSnapshot', () => {
  // Rising from below trend, crossing 100 in 2026-03: expansion by the latest months.
  const leading = series('2026-01', [98, 99, 100.5, 101.5, 102.5, 103.5, 104.5, 105.5, 106.5])
  const scores = series('2026-01', [30, 31, 33, 35, 38, 39, 40, 41, 41])

  it('ignores observations that were not yet public on the as-of date (no look-ahead)', () => {
    // 2026-09 is released on 2026-10-28, so on 2026-10-15 the latest public month is 2026-08.
    const snap = buildCycleSnapshot(leading, scores, '2026-10-15')!
    expect(snap.month).toBe('2026-08')
    expect(snap.signal?.score).toBe(41)
  })

  it('reports the stage, its age and the signal band', () => {
    const snap = buildCycleSnapshot(leading, scores, '2026-11-25')!
    expect(snap).toMatchObject({ stage: 'expansion', label: '擴張期', month: '2026-09', ageMonths: 2, isStale: false })
    expect(snap.signal).toEqual({ score: 41, label: '紅燈' })
  })

  it('flags a reading as stale once it is older than the allowed age', () => {
    const asOf = `${addMonths('2026-09', MAX_CYCLE_AGE_MONTHS + 1)}-15`
    expect(buildCycleSnapshot(leading, scores, asOf)!.isStale).toBe(true)
  })

  it('works without a signal score', () => {
    expect(buildCycleSnapshot(leading, [], '2026-11-25')!.signal).toBeNull()
  })

  it('is null when there is not enough public history', () => {
    expect(buildCycleSnapshot([], [], '2026-11-25')).toBeNull()
    expect(buildCycleSnapshot(leading, scores, '2026-02-01')).toBeNull()
  })
})

describe('getCycleSnapshot', () => {
  it('reads the stored cycle series from the database', () => {
    const db = new Database(':memory:')
    runMigrations(db)
    const toStored = (pts: MonthPoint[]) => pts.map(p => ({ date: `${p.month}-01`, value: p.value }))
    upsertSeries(seriesName('tw-leading'), toStored(series('2026-01', [98, 99, 100.5, 101.5, 102.5, 103.5])), db)
    upsertSeries(seriesName('tw-signal-score'), toStored(series('2026-01', [30, 31, 33, 35, 38, 39])), db)

    const snap = getCycleSnapshot('2026-08-10', db)!
    expect(snap.stage).toBe('expansion')
    expect(snap.signal).toEqual({ score: 39, label: '紅燈' })
  })

  it('is null before anything has been fetched', () => {
    const db = new Database(':memory:')
    runMigrations(db)
    expect(getCycleSnapshot('2026-08-10', db)).toBeNull()
  })
})
