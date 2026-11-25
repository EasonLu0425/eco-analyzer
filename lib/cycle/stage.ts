import { COMPOSITE_BASELINE } from './config'
import { addMonths } from './series'
import type { CycleStage, MonthPoint } from './types'

/** Momentum = leading composite now minus its value this many months ago. */
export const STAGE_MOMENTUM_MONTHS = 3

export interface StagePoint {
  month: string
  stage: CycleStage
  /** Composite value (100 = trend). */
  level: number
  /** Change vs. STAGE_MOMENTUM_MONTHS earlier. */
  momentum: number
}

export interface CurrentStage extends StagePoint {
  /** Consecutive months (including this one) the stage has stayed the same. */
  monthsInStage: number
}

export function classifyStage(level: number, momentum: number): CycleStage {
  if (level >= COMPOSITE_BASELINE) return momentum >= 0 ? 'expansion' : 'slowdown'
  return momentum >= 0 ? 'recovery' : 'contraction'
}

/** Stage for every month that has a value STAGE_MOMENTUM_MONTHS earlier. */
export function stageSeries(leading: readonly MonthPoint[]): StagePoint[] {
  const byMonth = new Map(leading.map(p => [p.month, p.value]))
  return leading.flatMap(p => {
    const before = byMonth.get(addMonths(p.month, -STAGE_MOMENTUM_MONTHS))
    if (before === undefined) return []
    const momentum = p.value - before
    return [{ month: p.month, stage: classifyStage(p.value, momentum), level: p.value, momentum }]
  })
}

export function currentStage(leading: readonly MonthPoint[]): CurrentStage | null {
  const series = stageSeries(leading)
  const last = series.at(-1)
  if (!last) return null
  let monthsInStage = 0
  for (let i = series.length - 1; i >= 0 && series[i].stage === last.stage; i--) monthsInStage++
  return { ...last, monthsInStage }
}

export interface StageGuide {
  label: string
  /** One-line description of where the cycle is. */
  summary: string
  /** How equities tend to behave in this stage (textbook framework). */
  stocks: string
  /** General guidance on deploying money; not personalised advice. */
  funds: string
  /** Short stance badge. */
  stance: string
}

export const STAGE_GUIDE: Record<CycleStage, StageGuide> = {
  recovery: {
    label: '復甦期',
    summary: '領先指標低於趨勢，但已開始回升：景氣剛走出谷底。',
    stocks: '股市領先景氣，常在數字還難看時就先漲，通常是風險報酬比最好的階段之一。',
    funds: '可分批提高持股：先小部位試單，領先指標連續回升再逐步加碼。',
    stance: '分批加碼',
  },
  expansion: {
    label: '擴張期',
    summary: '領先指標高於趨勢且仍在上升：景氣順風。',
    stocks: '獲利成長支撐股價，趨勢通常向上；後段要留意估值偏高與景氣過熱。',
    funds: '順勢持有、定期定額照常；避免一次重壓，保留部分現金應付回檔。',
    stance: '順勢持有',
  },
  slowdown: {
    label: '趨緩期',
    summary: '領先指標仍高於趨勢，但開始下滑：景氣出現見頂跡象。',
    stocks: '股市常提前反映，波動與回檔風險升高，利多出盡後容易高檔震盪。',
    funds: '停止追高加碼，分批獲利或降低槓桿，提高現金比重。',
    stance: '降低風險',
  },
  contraction: {
    label: '衰退期',
    summary: '領先指標低於趨勢且仍在下降：景氣下行。',
    stocks: '基本面持續轉弱，但股市常已提前下跌，低點多半早於指標落底。',
    funds: '不宜一次重壓，也不必全數觀望：以分批小額布局為主，並設定部位上限。',
    stance: '防守、分批試單',
  },
}
