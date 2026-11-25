import { describe, it, expect, beforeEach } from 'vitest'
import Database from 'better-sqlite3'
import { runMigrations } from '@/lib/db'
import { runPortfolioMigrations } from '@/lib/portfolio-db'
import { getAllocationAdvice } from '@/lib/allocation-advice'
import { seriesName } from '@/lib/cycle/config'
import { addMonths } from '@/lib/cycle/series'
import { SIZING } from '@/lib/position-sizing'
import { upsertSeries } from '@/lib/macro-store'
import { setCash, setHolding } from '@/lib/portfolio-store'

const PRICE_DAYS = 700   // 2023-01-01 .. 2024-11-30
const stored = (start: string, values: number[]) => values.map((value, i) => ({ date: `${addMonths(start, i)}-01`, value }))

describe('getAllocationAdvice with the business-cycle stage', () => {
  let db: Database.Database
  let pdb: Database.Database

  beforeEach(() => {
    db = new Database(':memory:')
    runMigrations(db)
    pdb = new Database(':memory:')
    runPortfolioMigrations(pdb)
    const stmt = db.prepare('INSERT INTO prices (ticker, date, close) VALUES (?, ?, ?)')
    for (let i = 0; i < PRICE_DAYS; i++) {
      stmt.run('0050.TW', new Date(Date.UTC(2023, 0, 1) + i * 86_400_000).toISOString().slice(0, 10), 50 + i * 0.05)
    }
    setCash(100_000, pdb)
    setHolding({ ticker: '0050.TW', shares: 0, avgCost: 0 }, pdb)
  })

  const cycleFactor = () => getAllocationAdvice(db, pdb)!.advice.factors.find(f => f.label === '景氣階段')

  it('applies the slowdown cut when the stored leading index is above trend but falling', () => {
    // Latest public month on 2024-12-01 is 2024-10 (released 2024-11-28): 106.5, down from 108 three months earlier.
    upsertSeries(seriesName('tw-leading'), stored('2024-01', [104, 105, 106, 107, 108, 108.5, 108, 107.5, 107, 106.5]), db)
    expect(cycleFactor()).toMatchObject({ delta: SIZING.cycleAdjust.slowdown })
  })

  it('stays neutral and notes it when the stored reading is too old', () => {
    upsertSeries(seriesName('tw-leading'), stored('2022-01', [104, 105, 106, 107, 108, 108.5, 108, 107.5, 107, 106.5]), db)
    const result = getAllocationAdvice(db, pdb)!
    expect(result.advice.factors.find(f => f.label === '景氣階段')?.delta).toBe(0)
    expect(result.advice.notes.some(n => n.includes('景氣階段'))).toBe(true)
  })

  it('stays neutral and notes it when no cycle data has been fetched', () => {
    const result = getAllocationAdvice(db, pdb)!
    expect(cycleFactor()?.delta).toBe(0)
    expect(result.advice.notes.some(n => n.includes('pnpm fetch-cycle'))).toBe(true)
  })
})
