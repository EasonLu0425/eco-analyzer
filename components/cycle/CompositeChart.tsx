import { COMPOSITE_BASELINE } from '@/lib/cycle/config'
import type { CompositeView } from '@/lib/cycle/load'
import { LineChart } from './LineChart'
import { CATEGORY_COLOR, formatSigned, formatValue } from './style'

export function CompositeChart({ composites }: { composites: readonly CompositeView[] }) {
  return (
    <section>
      <h2 className="text-lg font-semibold mb-1">三大指標走勢</h2>
      <p className="text-dim text-sm mb-4">
        台灣官方景氣指標（不含趨勢）。虛線 {COMPOSITE_BASELINE} 為長期趨勢：高於代表景氣優於趨勢，低於代表劣於趨勢。
        領先線轉折通常早於同時線、落後線。
      </p>
      <div className="flex flex-wrap gap-x-6 gap-y-2 mb-3">
        {composites.map(c => (
          <div key={c.id} className="flex items-baseline gap-2">
            <span className="inline-block w-3 h-0.5 self-center" style={{ backgroundColor: CATEGORY_COLOR[c.category] }} aria-hidden />
            <span className="text-sm">{c.label}</span>
            <span className="font-mono text-sm font-bold" style={{ color: CATEGORY_COLOR[c.category] }}>
              {c.latest ? formatValue(c.latest.value) : '—'}
            </span>
            {c.change3m !== null && (
              <span className="font-mono text-xs text-ghost">近 3 月 {formatSigned(c.change3m)}</span>
            )}
          </div>
        ))}
      </div>
      <LineChart
        series={composites.map(c => ({ id: c.id, label: c.label, color: CATEGORY_COLOR[c.category], points: c.points }))}
        ariaLabel="台灣領先、同時、落後指標近十年走勢"
        height={260}
        baseline={COMPOSITE_BASELINE}
        showAxes
        showTooltips
      />
    </section>
  )
}
