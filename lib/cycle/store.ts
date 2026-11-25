import type Database from 'better-sqlite3'
import { getSeries } from '../macro-store'
import { seriesName } from './config'
import type { MonthPoint } from './types'

/** Read a stored cycle series (`cycle:<id>`) as month-keyed points, oldest first. */
export function readCycleSeries(id: string, db?: Database.Database): MonthPoint[] {
  return getSeries(seriesName(id), db).map(p => ({ month: p.date.slice(0, 7), value: p.value }))
}
