import { COMPOSITE_BASELINE } from '@/lib/cycle/config'
import type { CycleView } from '@/lib/cycle/load'
import { STAGE_GUIDE } from '@/lib/cycle/stage'
import { STAGE_CLASS, TONE_CLASS, formatSigned, formatValue } from './style'

const WARN_DRAWDOWN_PCT = -5

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="font-mono text-xs text-ghost mb-1.5">{title}</p>
      <p className="text-sm text-dim leading-relaxed">{children}</p>
    </div>
  )
}

function MarketNote({ view }: { view: CycleView }) {
  const { market, latestTwMonth } = view
  if (!market) return null
  const warn = market.drawdownPct <= WARN_DRAWDOWN_PCT
  return (
    <p className={`text-sm leading-relaxed border-l-2 pl-3 ${warn ? 'border-hold text-hold' : 'border-edge text-dim'}`}>
      官方數據最新只到 {latestTwMonth}（每月約 27 日公布上月），比市場慢約 1 到 2 個月。
      {warn && (
        <>
          {' '}期間加權指數已從 {market.peakDate} 高點回落 {Math.abs(market.drawdownPct).toFixed(1)}%
          （{market.lastDate} 收 {formatValue(market.lastClose)}）。階段是景氣的「背景」，不是今天的進出場訊號。
        </>
      )}
    </p>
  )
}

export function StageBanner({ view }: { view: CycleView }) {
  const { stage, signal } = view
  if (!stage) return null
  const guide = STAGE_GUIDE[stage.stage]

  return (
    <section className="pb-8 border-b border-edge">
      <p className="font-mono text-xs text-ghost mb-3">
        領先指標所處階段 · 台灣官方資料至 {view.latestTwMonth}
      </p>
      <div className="flex flex-wrap items-baseline gap-x-5 gap-y-2 mb-2">
        <h1 className={`font-display text-5xl ${STAGE_CLASS[stage.stage]}`}>{guide.label}</h1>
        <span className={`font-mono text-sm border border-edge px-2 py-0.5 ${STAGE_CLASS[stage.stage]}`}>{guide.stance}</span>
        <span className="font-mono text-xs text-ghost">已持續 {stage.monthsInStage} 個月</span>
      </div>
      <p className="text-dim mb-5">{guide.summary}</p>

      <div className="flex flex-wrap gap-x-8 gap-y-3 mb-6">
        <div>
          <p className="font-mono text-xs text-ghost">領先指標（趨勢 {COMPOSITE_BASELINE}）</p>
          <p className="font-mono text-2xl font-bold">
            {formatValue(stage.level)}
            <span className={`ml-2 text-sm ${stage.momentum >= 0 ? 'text-buy' : 'text-avoid'}`}>
              近 3 月 {formatSigned(stage.momentum)}
            </span>
          </p>
        </div>
        {signal && (
          <div>
            <p className="font-mono text-xs text-ghost">景氣對策信號（{signal.month}）</p>
            <p className="font-mono text-2xl font-bold">
              {signal.score}
              <span className={`ml-2 text-sm ${TONE_CLASS[signal.tone]}`}>{signal.label} · {signal.meaning}</span>
            </p>
          </div>
        )}
      </div>

      <div className="grid gap-5 sm:grid-cols-2 mb-6">
        <Block title="股價傾向（景氣循環框架）">{guide.stocks}</Block>
        <Block title="資金運用參考">{guide.funds}</Block>
      </div>

      <MarketNote view={view} />
      <p className="text-ghost text-xs leading-relaxed mt-3">
        階段由規則判斷（領先指標高低於趨勢 {COMPOSITE_BASELINE} × 近 3 月升降），不是預測。領先指標內含股價指數，
        因此與股市有部分自我參照。下方「歷史檢驗」列出這個分法在加權指數上的實際表現。
      </p>
    </section>
  )
}
