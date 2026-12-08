/**
 * Latest known close for a held ticker. ETFs the app tracks live in the main price table;
 * other holdings (individual stocks) have their close in the portfolio database's quotes table.
 */
import type Database from 'better-sqlite3'
import { getQuote, type Quote } from './portfolio-store'
import { getPriceHistory } from './price-store'

export function latestHoldingPrice(
  ticker: string,
  db?: Database.Database,
  portfolioDb?: Database.Database,
): Quote | null {
  const tracked = getPriceHistory(ticker, 1, db)[0]
  if (tracked?.close != null) return { date: tracked.date, close: tracked.close }
  return getQuote(ticker, portfolioDb)
}
