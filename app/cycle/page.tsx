export const dynamic = 'force-dynamic'

import type { Metadata } from 'next'
import { BacktestTable } from '@/components/cycle/BacktestTable'
import { CategorySection } from '@/components/cycle/CategorySection'
import { CompositeChart } from '@/components/cycle/CompositeChart'
import { StageBanner } from '@/components/cycle/StageBanner'
import { getCycleView } from '@/lib/cycle/load'

export const metadata: Metadata = {
  title: '景氣循環 · EcoNews',
  description: '領先、同時、落後指標，判斷目前景氣階段與股市傾向',
}

function EmptyState() {
  return (
    <div className="py-16">
      <h1 className="font-display text-4xl mb-3">景氣循環</h1>
      <p className="text-dim mb-4">資料庫還沒有景氣指標資料。先執行一次蒐集：</p>
      <pre className="font-mono text-sm bg-lift border border-edge p-3 inline-block">pnpm fetch-cycle</pre>
    </div>
  )
}

export default function CyclePage() {
  const view = getCycleView()
  if (!view.hasData) return <EmptyState />

  return (
    <div className="space-y-12">
      <StageBanner view={view} />
      <CompositeChart composites={view.composites} />
      {view.sections.map(section => <CategorySection key={section.category} section={section} />)}
      <BacktestTable rows={view.backtest} currentStage={view.stage?.stage ?? null} />
      <footer className="text-ghost text-xs leading-relaxed border-t border-edge pt-4">
        資料來源：國發會「景氣指標及燈號」（data.gov.tw 開放資料）、美國聖路易聯儲 FRED。
        更新：執行 <span className="font-mono">pnpm fetch-cycle</span>（官方約每月 27 日公布上月數據）。
        本頁為景氣循環框架與歷史統計，不構成投資建議。
      </footer>
    </div>
  )
}
