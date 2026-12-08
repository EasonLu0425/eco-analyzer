/**
 * Daily closes for held tickers the main price table does not track (individual stocks).
 * Stored in the git-ignored portfolio database, never in the committed main one.
 */
import type Database from 'better-sqlite3'
import { getHoldings, saveQuote } from '@/lib/portfolio-store'
import { fetchPriceData } from './fetcher'
import { TICKERS } from './index'

/** Window fetched to find the latest close; wide enough to span long market holidays. */
const LOOKBACK_DAYS = 14
/** Parallel Yahoo requests at a time. */
const CONCURRENCY = 5

const TRACKED = new Set<string>(TICKERS)

export interface QuoteRefresh {
  updated: string[]
  missing: string[]   // Yahoo returned no data (wrong suffix, delisted) or the request failed
}

async function refreshOne(ticker: string, portfolioDb?: Database.Database): Promise<boolean> {
  const now = new Date()
  const from = new Date(now)
  from.setUTCDate(from.getUTCDate() - LOOKBACK_DAYS)
  try {
    const last = (await fetchPriceData(ticker, from, now)).at(-1)
    if (!last) return false
    saveQuote(ticker, { date: last.date, close: last.close }, portfolioDb)
    return true
  } catch {
    return false   // reported as missing; not logged, since logs/ is committed and would reveal the ticker
  }
}

export async function refreshHoldingQuotes(
  tickers: readonly string[],
  portfolioDb?: Database.Database,
): Promise<QuoteRefresh> {
  const pending = [...new Set(tickers)].filter(t => !TRACKED.has(t))
  const updated: string[] = []
  const missing: string[] = []
  for (let i = 0; i < pending.length; i += CONCURRENCY) {
    const batch = pending.slice(i, i + CONCURRENCY)
    const results = await Promise.all(batch.map(t => refreshOne(t, portfolioDb)))
    batch.forEach((t, j) => (results[j] ? updated : missing).push(t))
  }
  return { updated, missing }
}

/** Refresh every held ticker that is not already covered by the main price update. */
export async function refreshAllHoldingQuotes(portfolioDb?: Database.Database): Promise<QuoteRefresh> {
  const result = await refreshHoldingQuotes(getHoldings(portfolioDb).map(h => h.ticker), portfolioDb)
  // Counts only: logs/ is committed to git, and ticker names would reveal the personal portfolio.
  console.log(`[quotes] holdings quotes updated ${result.updated.length}, missing ${result.missing.length}`)
  return result
}
