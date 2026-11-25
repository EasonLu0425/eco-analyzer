import type { IndicatorView } from '@/lib/cycle/load'
import { LineChart } from './LineChart'
import { CATEGORY_COLOR, TONE_CLASS, TONE_LABEL, formatSigned, formatValue } from './style'

type Props = {
  view: IndicatorView
}

const REGION_LABEL = { TW: '台', US: '美' } as const

/** Emphasise the explanation that matches where the indicator is heading now. */
function meaningClass(isActive: boolean): string {
  return isActive ? 'text-ink' : 'text-ghost'
}

export function IndicatorCard({ view }: Props) {
  const { def, points, latest, change3m, tone } = view
  const isRising = change3m !== null && change3m > 0
  const isFalling = change3m !== null && change3m < 0

  return (
    <article className="border border-edge bg-lift p-4">
      <header className="flex items-start justify-between gap-3 mb-2">
        <div>
          <p className="text-sm font-medium leading-snug">
            <span className="font-mono text-[10px] text-ghost border border-edge px-1 mr-1.5 align-middle">
              {REGION_LABEL[def.region]}
            </span>
            {def.label}
          </p>
          <p className="font-mono text-[11px] text-ghost mt-0.5">{latest ? `${latest.month} 數據` : '尚無資料'}</p>
        </div>
        <div className="text-right shrink-0">
          <p className="font-mono text-lg font-bold">{latest ? formatValue(latest.value, def.unit) : '—'}</p>
          {change3m !== null && (
            <p className={`font-mono text-[11px] ${TONE_CLASS[tone]}`}>
              近 3 月 {formatSigned(change3m)} · {TONE_LABEL[tone]}
            </p>
          )}
        </div>
      </header>

      <LineChart
        series={[{ id: def.id, label: def.label, color: CATEGORY_COLOR[def.category], points }]}
        ariaLabel={`${def.label}近五年走勢`}
        height={64}
      />

      <dl className="mt-2 space-y-1 text-xs leading-relaxed">
        <div className={`flex gap-1.5 ${meaningClass(isRising)}`}>
          <dt className="shrink-0 font-mono">上升</dt>
          <dd>{def.up}</dd>
        </div>
        <div className={`flex gap-1.5 ${meaningClass(isFalling)}`}>
          <dt className="shrink-0 font-mono">下降</dt>
          <dd>{def.down}</dd>
        </div>
      </dl>
    </article>
  )
}
