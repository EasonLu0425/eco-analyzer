import { describe, it, expect, vi, beforeEach } from 'vitest'
import Database from 'better-sqlite3'
import type { PriceRecord } from '@/types'
import { runPortfolioMigrations } from '@/lib/portfolio-db'
import { getQuote, setHoldings } from '@/lib/portfolio-store'

vi.mock('../fetcher', () => ({
  fetchPriceData: vi.fn(),
}))

import { fetchPriceData } from '../fetcher'
import { refreshAllHoldingQuotes, refreshHoldingQuotes } from '../holding-quotes'

const mockFetch = vi.mocked(fetchPriceData)

const bar = (date: string, close: number): PriceRecord => ({ date, open: close, high: close, low: close, close, volume: 1 })

let db: Database.Database

beforeEach(() => {
  mockFetch.mockReset()
  db = new Database(':memory:')
  runPortfolioMigrations(db)
})

describe('refreshHoldingQuotes', () => {
  it('stores the latest close and skips tickers the main price table already tracks', async () => {
    mockFetch.mockResolvedValue([bar('2026-11-19', 1000), bar('2026-11-20', 980)])
    const result = await refreshHoldingQuotes(['2330.TW', '0050.TW', '2330.TW'], db)
    expect(result).toEqual({ updated: ['2330.TW'], missing: [] })
    expect(mockFetch).toHaveBeenCalledTimes(1)
    expect(getQuote('2330.TW', db)).toEqual({ date: '2026-11-20', close: 980 })
  })

  it('reports tickers with no data or a failed request as missing', async () => {
    mockFetch.mockImplementation(async ticker => {
      if (ticker === '6488.TW') return []
      throw new Error('Not Found')
    })
    const result = await refreshHoldingQuotes(['6488.TW', '9999.TW'], db)
    expect(result).toEqual({ updated: [], missing: ['6488.TW', '9999.TW'] })
    expect(getQuote('6488.TW', db)).toBeNull()
  })

  it('handles more tickers than one concurrent batch', async () => {
    mockFetch.mockResolvedValue([bar('2026-11-20', 50)])
    const tickers = Array.from({ length: 12 }, (_, i) => `${2300 + i}.TW`)
    const result = await refreshHoldingQuotes(tickers, db)
    expect(result.updated).toEqual(tickers)
  })
})

describe('refreshAllHoldingQuotes', () => {
  it('refreshes every held ticker', async () => {
    setHoldings([{ ticker: '2330.TW', shares: 1, avgCost: 1 }, { ticker: '00878.TW', shares: 0 }], db)
    mockFetch.mockResolvedValue([bar('2026-11-20', 980)])
    const result = await refreshAllHoldingQuotes(db)
    expect(result.updated).toEqual(['2330.TW'])   // 00878.TW is tracked by the main price table
  })
})
