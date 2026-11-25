import { FORWARD_HORIZONS, type HorizonStat, type StageReturnRow } from '@/lib/cycle/backtest'
import { STAGE_GUIDE } from '@/lib/cycle/stage'
import type { CycleStage } from '@/lib/cycle/types'
import { STAGE_CLASS } from './style'

type Props = {
  rows: readonly StageReturnRow[]
  currentStage: CycleStage | null
}

const PCT_DIGITS = 1
const pct = (v: number): string => `${v >= 0 ? '+' : '−'}${Math.abs(v * 100).toFixed(PCT_DIGITS)}%`

function Cell({ stat }: { stat: HorizonStat | null }) {
  if (!stat) return <td className="py-2 px-2 text-right font-mono text-ghost">—</td>
  return (
    <td className="py-2 px-2 text-right">
      <span className={`font-mono font-bold ${stat.avgReturn >= 0 ? 'text-buy' : 'text-avoid'}`}>{pct(stat.avgReturn)}</span>
      <span className="block font-mono text-[11px] text-ghost">
        上漲 {Math.round(stat.hitRate * 100)}% · n={stat.n}
      </span>
    </td>
  )
}

const SHORT_HORIZON = 3

/** One plain-language line: how the current stage compares with the baseline, and which stage was weakest. */
function takeaway(rows: readonly StageReturnRow[], currentStage: CycleStage | null): string | null {
  const baseline = rows.find(r => r.stage === 'all')?.horizons[SHORT_HORIZON]
  const current = rows.find(r => r.stage === currentStage)?.horizons[SHORT_HORIZON]
  const staged = rows.filter((r): r is StageReturnRow & { stage: CycleStage } => r.stage !== 'all' && r.horizons[SHORT_HORIZON] !== null)
  if (!baseline || !current || currentStage === null || staged.length === 0) return null
  const worst = staged.reduce((a, b) => (a.horizons[SHORT_HORIZON]!.avgReturn <= b.horizons[SHORT_HORIZON]!.avgReturn ? a : b))
  return (
    `目前的${STAGE_GUIDE[currentStage].label}，過去之後 ${SHORT_HORIZON} 個月平均 ${pct(current.avgReturn)}（基準 ${pct(baseline.avgReturn)}）；` +
    `${SHORT_HORIZON} 個月表現最弱的是${STAGE_GUIDE[worst.stage].label}（${pct(worst.horizons[SHORT_HORIZON]!.avgReturn)}）。這是過去的統計，不是保證。`
  )
}

export function BacktestTable({ rows, currentStage }: Props) {
  const summary = takeaway(rows, currentStage)
  return (
    <section id="backtest" className="scroll-mt-20">
      <h2 className="text-lg font-semibold mb-1">歷史檢驗：各階段之後，加權指數實際怎麼走</h2>
      <p className="text-dim text-sm mb-4">
        用同一套規則回看過去，每個月標出當時的階段，再看之後 3、6、12 個月加權指數的平均報酬。
        進場日取該月資料公布後（次月 28 日）的第一個交易日，避免偷看未來。
      </p>
      <div className="overflow-x-auto">
        <table className="w-full text-sm border-collapse">
          <thead>
            <tr className="border-b border-edge text-ghost font-mono text-xs">
              <th className="py-2 px-2 text-left font-normal">階段</th>
              <th className="py-2 px-2 text-right font-normal">月數</th>
              {FORWARD_HORIZONS.map(h => <th key={h} className="py-2 px-2 text-right font-normal">{h} 個月後</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map(row => {
              const isAll = row.stage === 'all'
              const isCurrent = !isAll && row.stage === currentStage
              return (
                <tr key={row.stage} className={`border-b border-edge ${isAll ? 'text-dim' : ''} ${isCurrent ? 'bg-lift' : ''}`}>
                  <td className={`py-2 px-2 ${isAll ? '' : STAGE_CLASS[row.stage as CycleStage]}`}>
                    {isAll ? '全部月份（基準）' : STAGE_GUIDE[row.stage as CycleStage].label}
                    {isCurrent && <span className="ml-2 font-mono text-[11px] text-ghost">← 現在</span>}
                  </td>
                  <td className="py-2 px-2 text-right font-mono">{row.months}</td>
                  {FORWARD_HORIZONS.map(h => <Cell key={h} stat={row.horizons[h]} />)}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {summary && <p className="mt-4 text-sm leading-relaxed">{summary}</p>}
      <ul className="mt-4 space-y-1 text-xs text-ghost leading-relaxed list-disc pl-4">
        <li>每月一筆樣本、報酬區間互相重疊，真正獨立的景氣循環只有少數幾輪，數字僅供參考。</li>
        <li>樣本期間（約 2016 年底起）大多是長多行情，各階段都容易為正；要看的是各階段與「基準」的相對差異。</li>
        <li>國發會每月會回溯修正歷史指數，這裡用的是修正後的數字，結果會比當時即時看到的漂亮。</li>
        <li>領先指標含股價指數，階段判斷與股市走勢有部分重疊，不是完全獨立的訊號。</li>
      </ul>
    </section>
  )
}
