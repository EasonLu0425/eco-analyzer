import type { SectionView } from '@/lib/cycle/load'
import type { CycleRegion } from '@/lib/cycle/types'
import { IndicatorCard } from './IndicatorCard'
import { CATEGORY_COLOR } from './style'

type Props = {
  section: SectionView
}

const REGION_TITLE: Record<CycleRegion, string> = {
  TW: '台灣（國發會官方指標）',
  US: '美國（FRED）',
}

const REGIONS: readonly CycleRegion[] = ['TW', 'US']

export function CategorySection({ section }: Props) {
  const color = CATEGORY_COLOR[section.category]
  return (
    <section id={section.category} className="scroll-mt-20">
      <div className="flex items-center gap-3 mb-1">
        <span className="inline-block w-1 h-6" style={{ backgroundColor: color }} aria-hidden />
        <h2 className="text-lg font-semibold">{section.label}</h2>
        <span className="text-dim text-sm">{section.hint}</span>
      </div>
      {REGIONS.map(region => {
        const items = section.indicators.filter(i => i.def.region === region)
        if (items.length === 0) return null
        return (
          <div key={region} className="mt-5">
            <p className="font-mono text-xs text-ghost mb-2">{REGION_TITLE[region]} · {items.length} 項</p>
            <div className="grid gap-3 sm:grid-cols-2">
              {items.map(view => <IndicatorCard key={view.def.id} view={view} />)}
            </div>
          </div>
        )
      })}
    </section>
  )
}
