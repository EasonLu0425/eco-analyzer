import { releaseDate } from './release'
import { addMonths } from './series'
import type { StagePoint } from './stage'
import type { CycleStage } from './types'

export interface PricePoint {
  date: string // YYYY-MM-DD
  close: number
}

export const FORWARD_HORIZONS = [3, 6, 12] as const
export type Horizon = (typeof FORWARD_HORIZONS)[number]

export interface HorizonStat {
  n: number
  avgReturn: number
  hitRate: number
}

export interface StageReturnRow {
  /** `all` is the unconditional baseline over the same months. */
  stage: CycleStage | 'all'
  months: number
  horizons: Record<Horizon, HorizonStat | null>
}

/** Index of the first price on or after `date`, or -1. */
function firstOnOrAfter(prices: readonly PricePoint[], date: string): number {
  let lo = 0
  let hi = prices.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (prices[mid].date < date) lo = mid + 1
    else hi = mid
  }
  return lo < prices.length ? lo : -1
}

function forwardReturn(prices: readonly PricePoint[], entryIdx: number, targetDate: string): number | null {
  const last = prices[prices.length - 1]
  if (targetDate > last.date) return null
  const exitIdx = firstOnOrAfter(prices, targetDate)
  return exitIdx < 0 ? null : prices[exitIdx].close / prices[entryIdx].close - 1
}

function summarize(returns: readonly number[]): HorizonStat | null {
  if (returns.length === 0) return null
  const sum = returns.reduce((a, b) => a + b, 0)
  return { n: returns.length, avgReturn: sum / returns.length, hitRate: returns.filter(r => r > 0).length / returns.length }
}

interface Sample {
  stage: CycleStage
  returns: Record<Horizon, number | null>
}

function sampleFor(point: StagePoint, prices: readonly PricePoint[]): Sample | null {
  const entryDate = releaseDate(point.month)
  if (prices.length === 0 || entryDate < prices[0].date) return null
  const entryIdx = firstOnOrAfter(prices, entryDate)
  if (entryIdx < 0) return null
  const returns = Object.fromEntries(
    FORWARD_HORIZONS.map(h => [h, forwardReturn(prices, entryIdx, releaseDate(addMonths(point.month, h)))]),
  ) as Record<Horizon, number | null>
  return { stage: point.stage, returns }
}

function rowFor(stage: CycleStage | 'all', samples: readonly Sample[]): StageReturnRow {
  const horizons = Object.fromEntries(
    FORWARD_HORIZONS.map(h => [h, summarize(samples.flatMap(s => (s.returns[h] === null ? [] : [s.returns[h] as number])))]),
  ) as Record<Horizon, HorizonStat | null>
  return { stage, months: samples.length, horizons }
}

const STAGE_ORDER: readonly CycleStage[] = ['recovery', 'expansion', 'slowdown', 'contraction']

/**
 * Forward index returns after each month's stage, entered only once that month's data was public.
 * Windows overlap (one sample per month), so the effective number of independent episodes is far
 * smaller than `months`; treat the table as descriptive, not as a trading rule.
 */
export function stageForwardReturns(stages: readonly StagePoint[], prices: readonly PricePoint[]): StageReturnRow[] {
  const samples = stages.flatMap(p => {
    const s = sampleFor(p, prices)
    return s ? [s] : []
  })
  return [...STAGE_ORDER.map(stage => rowFor(stage, samples.filter(s => s.stage === stage))), rowFor('all', samples)]
}
