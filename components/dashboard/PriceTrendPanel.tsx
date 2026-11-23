'use client'

import { useId } from 'react'
import type { PriceRecord, PriceTrend } from '@/types'
import { buildChartGeometry, PRICE_CHART_DAYS, seriesChangePct } from '@/lib/price-chart'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'

const TICKER_LABELS: Record<string, string> = {
  '0050.TW':  '元大台灣50 (0050)',
  '00692.TW': '富邦公司治理 (00692)',
  '00878.TW': '國泰永續高股息 (00878)',
  '^TWII':    '台灣加權指數 (TWII)',
  '^GSPC':    'S&P 500 指數 (GSPC)',
}

const TICKER_SHORT: Record<string, string> = {
  '0050.TW':  '0050',
  '00692.TW': '00692',
  '00878.TW': '00878',
  '^TWII':    'TWII',
  '^GSPC':    'GSPC',
}

const CHART_WIDTH = 500
const CHART_HEIGHT = 120
const CHART_PAD_Y = 14

function ChangeChip({ value }: { value: number | null | undefined }) {
  if (value == null) return <span className="font-mono text-xs text-ghost">N/A</span>
  const pos = value >= 0
  return (
    <span className={`font-mono text-xs ${pos ? 'text-buy' : 'text-avoid'}`}>
      {pos ? '+' : ''}{value.toFixed(2)}%
    </span>
  )
}

function ChangeStat({ label, value }: { label: string; value: number | null | undefined }) {
  return (
    <div className="text-right">
      <p className="font-mono text-xs text-ghost">{label}</p>
      <ChangeChip value={value} />
    </div>
  )
}

function RecentChart({ records }: { records: readonly PriceRecord[] }) {
  const gradientId = useId()

  if (records.length === 0) {
    return <p className="text-ghost text-sm py-6">尚無近 {PRICE_CHART_DAYS} 日價格資料</p>
  }

  const geometry = buildChartGeometry(records, {
    width: CHART_WIDTH,
    height: CHART_HEIGHT,
    // Half a column on each side so every point sits at the centre of its readout column below.
    padX: CHART_WIDTH / (records.length * 2),
    padY: CHART_PAD_Y,
  })
  if (!geometry) return null

  const tone = (geometry.changePct ?? 0) >= 0 ? 'text-buy' : 'text-avoid'
  const lastIndex = geometry.points.length - 1

  return (
    <div>
      <svg
        viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
        className={`w-full h-auto ${tone}`}
        role="img"
        aria-label={`近 ${records.length} 日收盤價走勢`}
      >
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="currentColor" stopOpacity="0.18" />
            <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={geometry.areaPath} fill={`url(#${gradientId})`} />
        <path
          d={geometry.linePath}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {geometry.points.map((p, i) => (
          <circle
            key={p.date}
            cx={p.x}
            cy={p.y}
            r={i === lastIndex ? 4.5 : 3}
            fill="currentColor"
          />
        ))}
      </svg>
      <div
        className="grid mt-2"
        style={{ gridTemplateColumns: `repeat(${geometry.points.length}, minmax(0, 1fr))` }}
      >
        {geometry.points.map((p, i) => (
          <div key={p.date} className="text-center">
            <p className="font-mono text-[10px] text-ghost">{p.date.slice(5)}</p>
            <p className={`font-mono text-xs ${i === lastIndex ? 'text-ink' : 'text-dim'}`}>
              {p.close.toFixed(2)}
            </p>
          </div>
        ))}
      </div>
    </div>
  )
}

function Range52w({ trend }: { trend: PriceTrend }) {
  if (trend.high52w == null || trend.low52w == null) return null

  const positionPct =
    trend.high52w > trend.low52w
      ? Math.round(((trend.currentClose - trend.low52w) / (trend.high52w - trend.low52w)) * 100)
      : null

  return (
    <div className="mt-5 flex items-center gap-3">
      <span className="font-mono text-xs text-ghost w-14 shrink-0">{trend.low52w.toFixed(0)}</span>
      <div className="flex-1 relative h-px bg-edge">
        {positionPct != null && (
          <div
            className="absolute top-1/2 -translate-y-1/2 w-1.5 h-1.5 rounded-full bg-dim"
            style={{ left: `${positionPct}%` }}
          />
        )}
      </div>
      <span className="font-mono text-xs text-ghost w-14 text-right shrink-0">{trend.high52w.toFixed(0)}</span>
      {positionPct != null && (
        <span className="font-mono text-xs text-ghost w-8 text-right shrink-0">{positionPct}%</span>
      )}
    </div>
  )
}

function TickerDetail({ trend, records }: { trend: PriceTrend; records: readonly PriceRecord[] }) {
  const fullLabel = TICKER_LABELS[trend.ticker] ?? trend.ticker
  const recentChange = seriesChangePct(records)

  return (
    <div className="pt-5">
      <div className="flex items-end justify-between gap-4 mb-4">
        <div className="min-w-0">
          <p className="text-dim text-xs truncate mb-1">{fullLabel}</p>
          <p className="font-mono text-ink text-2xl font-medium">{trend.currentClose.toFixed(2)}</p>
        </div>
        <div className="flex items-center gap-6 shrink-0">
          <ChangeStat label={`${PRICE_CHART_DAYS}日`} value={recentChange} />
          <ChangeStat label="30日" value={trend.change30d} />
          <ChangeStat label="90日" value={trend.change90d} />
        </div>
      </div>
      <RecentChart records={records} />
      <Range52w trend={trend} />
    </div>
  )
}

interface PriceTrendPanelProps {
  trends: PriceTrend[]
  /** Most recent daily bars per ticker (ascending by date), as returned by getPriceHistory. */
  series: Record<string, PriceRecord[]>
}

export function PriceTrendPanel({ trends, series }: PriceTrendPanelProps) {
  if (!trends || trends.length === 0) {
    return (
      <p className="text-ghost text-sm">
        尚無價格資料 — 執行 <code className="font-mono">pnpm fetch-prices</code> 取得
      </p>
    )
  }

  return (
    <Tabs defaultValue={trends[0].ticker}>
      <TabsList className="bg-transparent border-0 p-0 gap-1 flex-wrap">
        {trends.map(t => (
          <TabsTrigger
            key={t.ticker}
            value={t.ticker}
            className="flex-none px-3 py-1 text-xs font-mono rounded-md"
          >
            {TICKER_SHORT[t.ticker] ?? t.ticker}
          </TabsTrigger>
        ))}
      </TabsList>
      {trends.map(t => (
        <TabsContent key={t.ticker} value={t.ticker}>
          <TickerDetail trend={t} records={series[t.ticker] ?? []} />
        </TabsContent>
      ))}
    </Tabs>
  )
}
