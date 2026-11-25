/** Position of an indicator in the business cycle: what it tends to do before, during, or after turns. */
export type CycleCategory = 'leading' | 'coincident' | 'lagging'

export type CycleRegion = 'TW' | 'US'

/** Cycle stage derived from the leading composite: level vs. its trend line × 3-month momentum. */
export type CycleStage = 'recovery' | 'expansion' | 'slowdown' | 'contraction'

/** One monthly observation. `month` is the observation month (YYYY-MM), not the release date. */
export interface MonthPoint {
  month: string
  value: number
}

export type IndicatorSource =
  /** Column of a CSV inside the NDC (國發會) 景氣指標及燈號 open-data bundle. */
  | { kind: 'ndc'; file: string; column: string }
  /** FRED series; daily and weekly series are averaged into months. */
  | { kind: 'fred'; id: string; aggregate: 'month' | 'mean' }

export interface IndicatorDef {
  /** Stable id; the stored series name is `cycle:<id>`. */
  id: string
  category: CycleCategory
  region: CycleRegion
  label: string
  /** Unit of the displayed (post-transform) value, e.g. '%' or '千戶'. */
  unit: string
  source: IndicatorSource
  /** `yoy` displays the year-over-year % change of the stored level series. */
  transform: 'level' | 'yoy'
  /** Whether a rising reading is generally good news for equities (drives the green/red tone). */
  risingIsBullish: boolean
  /** What a rising reading usually means for stocks. */
  up: string
  /** What a falling reading usually means for stocks. */
  down: string
}

export type Tone = 'bullish' | 'bearish' | 'flat'
