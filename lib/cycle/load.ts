import { getPriceHistory } from '../price-store'
import { stageForwardReturns, type PricePoint, type StageReturnRow } from './backtest'
import {
  CATEGORY_HINT, CATEGORY_LABEL, COMPOSITES, INDICATORS, SIGNAL_SCORE, bandForScore,
} from './config'
import { readCycleSeries } from './store'
import { changeOver, lastMonths, trendTone, TONE_LOOKBACK_MONTHS, yearOverYear } from './series'
import { currentStage, stageSeries, type CurrentStage } from './stage'
import type { CycleCategory, IndicatorDef, MonthPoint, Tone } from './types'

const COMPOSITE_CHART_MONTHS = 120
const CARD_CHART_MONTHS = 60
const DRAWDOWN_SESSIONS = 260
const INDEX_TICKER = '^TWII'
const ALL_BARS = 100000

export interface CompositeView {
  id: string
  category: CycleCategory
  label: string
  points: MonthPoint[]
  latest: MonthPoint | null
  change3m: number | null
}

export interface IndicatorView {
  def: IndicatorDef
  points: MonthPoint[]
  latest: MonthPoint | null
  change3m: number | null
  tone: Tone
}

export interface SectionView {
  category: CycleCategory
  label: string
  hint: string
  indicators: IndicatorView[]
}

export interface SignalView {
  score: number
  month: string
  label: string
  meaning: string
  tone: Tone
}

export interface MarketNote {
  drawdownPct: number
  peakDate: string
  lastDate: string
  lastClose: number
}

export interface CycleView {
  hasData: boolean
  composites: CompositeView[]
  stage: CurrentStage | null
  signal: SignalView | null
  market: MarketNote | null
  sections: SectionView[]
  backtest: StageReturnRow[]
  /** Latest observation month across the Taiwan official series. */
  latestTwMonth: string | null
}

export type SeriesReader = (id: string) => MonthPoint[]

const CATEGORIES: readonly CycleCategory[] = ['leading', 'coincident', 'lagging']

function toView(points: MonthPoint[]): { points: MonthPoint[]; latest: MonthPoint | null; change3m: number | null } {
  return { points, latest: points.at(-1) ?? null, change3m: changeOver(points, TONE_LOOKBACK_MONTHS) }
}

function indicatorView(def: IndicatorDef, read: SeriesReader): IndicatorView {
  const raw = read(def.id)
  const shown = def.transform === 'yoy' ? yearOverYear(raw) : raw
  const points = lastMonths(shown, CARD_CHART_MONTHS)
  return { def, ...toView(points), tone: trendTone(shown, def.risingIsBullish) }
}

function signalView(read: SeriesReader): SignalView | null {
  const last = read(SIGNAL_SCORE.id).at(-1)
  if (!last) return null
  const band = bandForScore(last.value)
  return { score: last.value, month: last.month, label: band.label, meaning: band.meaning, tone: band.tone }
}

function marketNote(prices: readonly PricePoint[]): MarketNote | null {
  const recent = prices.slice(-DRAWDOWN_SESSIONS)
  const last = recent.at(-1)
  if (!last) return null
  const peak = recent.reduce((best, p) => (p.close > best.close ? p : best), recent[0])
  return { drawdownPct: (last.close / peak.close - 1) * 100, peakDate: peak.date, lastDate: last.date, lastClose: last.close }
}

/** Pure view-model builder: `read` returns a stored series by id, `prices` is the index's daily closes. */
export function buildCycleView(read: SeriesReader, prices: readonly PricePoint[]): CycleView {
  const composites = COMPOSITES.map(c => {
    const all = read(c.id)
    return { id: c.id, category: c.category, label: c.label, ...toView(lastMonths(all, COMPOSITE_CHART_MONTHS)) }
  })
  const leading = read(COMPOSITES[0].id)
  const stages = stageSeries(leading)
  return {
    hasData: leading.length > 0,
    composites,
    stage: currentStage(leading),
    signal: signalView(read),
    market: marketNote(prices),
    sections: CATEGORIES.map(category => ({
      category,
      label: CATEGORY_LABEL[category],
      hint: CATEGORY_HINT[category],
      indicators: INDICATORS.filter(d => d.category === category).map(d => indicatorView(d, read)),
    })),
    backtest: stageForwardReturns(stages, prices),
    latestTwMonth: leading.at(-1)?.month ?? null,
  }
}

export function getCycleView(): CycleView {
  const prices = getPriceHistory(INDEX_TICKER, ALL_BARS).map(r => ({ date: r.date, close: r.close }))
  return buildCycleView(id => readCycleSeries(id), prices)
}
