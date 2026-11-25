/**
 * "Where is the business cycle as of date D?", for the daily analysis and position sizing.
 *
 * Point-in-time: only observations that were public on D are used (see release.ts), so a back-filled
 * report for an earlier day does not see data released afterwards. Stored values are the latest
 * revision NDC published, so this is "as known by D" only up to those revisions.
 */
import type Database from 'better-sqlite3'
import { COMPOSITES, SIGNAL_SCORE, bandForScore } from './config'
import { isPublicBy, monthsBetween } from './release'
import { STAGE_GUIDE, currentStage } from './stage'
import { readCycleSeries } from './store'
import type { CycleStage, MonthPoint } from './types'

/** Older than this and the reading no longer describes the current cycle (official data lags 1–2 months). */
export const MAX_CYCLE_AGE_MONTHS = 4

export interface CycleSnapshot {
  stage: CycleStage
  label: string
  /** Observation month of the latest public leading-index value (YYYY-MM). */
  month: string
  level: number
  momentum: number
  monthsInStage: number
  /** Months between that observation and `asOfDate`. */
  ageMonths: number
  isStale: boolean
  /** 景氣對策信號 (score and band label) when available. */
  signal: { score: number; label: string } | null
}

const LEADING_ID = COMPOSITES[0].id

/** Pure core: build the snapshot from already-loaded series. */
export function buildCycleSnapshot(
  leading: readonly MonthPoint[],
  scores: readonly MonthPoint[],
  asOfDate: string,
): CycleSnapshot | null {
  const stage = currentStage(leading.filter(p => isPublicBy(p.month, asOfDate)))
  if (!stage) return null
  const ageMonths = monthsBetween(stage.month, asOfDate.slice(0, 7))
  const score = scores.filter(p => isPublicBy(p.month, asOfDate)).at(-1)
  return {
    stage: stage.stage,
    label: STAGE_GUIDE[stage.stage].label,
    month: stage.month,
    level: stage.level,
    momentum: stage.momentum,
    monthsInStage: stage.monthsInStage,
    ageMonths,
    isStale: ageMonths > MAX_CYCLE_AGE_MONTHS,
    signal: score ? { score: score.value, label: bandForScore(score.value).label } : null,
  }
}

/** Null when no cycle data has been fetched yet (run `pnpm fetch-cycle`). */
export function getCycleSnapshot(asOfDate: string, db?: Database.Database): CycleSnapshot | null {
  return buildCycleSnapshot(readCycleSeries(LEADING_ID, db), readCycleSeries(SIGNAL_SCORE.id, db), asOfDate)
}
