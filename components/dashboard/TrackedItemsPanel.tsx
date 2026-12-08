import { STALE_DROP_AFTER_DAYS, type TimelineEntry, type TrackedItemWithLatest, type TrackedKind } from '@/lib/tracked-constants'
import { daysSince } from '@/lib/watch-keys'
import { TrackedItemControls } from './TrackedItemControls'

const KIND_LABEL: Record<TrackedKind, string> = { event: '事件', indicator: '指標', thread: '新聞線' }
const STATUS_LABEL = { resolved: '已結案', dropped: '已剔除' } as const

/** Days of silence after which an active item is shown faded, ahead of being dropped automatically. */
const FADE_AFTER_DAYS = Math.floor(STALE_DROP_AFTER_DAYS / 2)

interface PanelProps {
  active: readonly TrackedItemWithLatest[]
  closed: readonly TrackedItemWithLatest[]
  /** Timeline per item id, loaded by the page so this component stays presentational. */
  timelines: Readonly<Record<string, readonly TimelineEntry[]>>
  /** Today's date (YYYY-MM-DD). */
  today: string
}

const stars = (importance: number): string => '★'.repeat(importance) + '☆'.repeat(3 - importance)

function Timeline({ entries }: { entries: readonly TimelineEntry[] }) {
  if (entries.length === 0) return null
  return (
    <details className="mt-1">
      <summary className="cursor-pointer font-mono text-xs text-zinc-500 hover:text-zinc-400">時間軸（{entries.length}）</summary>
      <ol className="mt-1 space-y-1 border-l border-zinc-800 pl-3">
        {[...entries].reverse().map(e => (
          <li key={`${e.date}-${e.source}`} className="text-xs leading-relaxed text-zinc-400">
            <span className="font-mono text-zinc-500">{e.date}</span> {e.note}
            <span className="block text-zinc-500">來源：{e.source}</span>
          </li>
        ))}
      </ol>
    </details>
  )
}

function ActiveItem({ item, entries, today }: { item: TrackedItemWithLatest; entries: readonly TimelineEntry[]; today: string }) {
  const idle = daysSince(item.lastUpdateDate, today)
  // The timeline's first entry is the opening note, which just repeats "why"; only later entries are progress.
  const hasProgress = entries.length > 1
  const faded = !item.pinned && idle > FADE_AFTER_DAYS
  return (
    <li className={`space-y-1 ${faded ? 'opacity-60' : ''}`}>
      <p className="text-sm text-zinc-200">
        {item.title}
        <span className="ml-2 font-mono text-xs text-zinc-500">
          {KIND_LABEL[item.kind]} · {stars(item.importance)}{item.pinned ? ' · 已釘選' : ''}
        </span>
      </p>
      <p className="text-xs leading-relaxed text-zinc-400">
        <span className="font-mono text-zinc-500">為何追蹤</span> {item.why}
        <span className="block"><span className="font-mono text-zinc-500">下一步</span> {item.nextTrigger}</span>
        <span className="block"><span className="font-mono text-zinc-500">結案條件</span> {item.resolution}</span>
      </p>
      <p className="text-xs leading-relaxed text-zinc-300">
        {hasProgress ? `最新：${item.latestNote}` : '尚無後續進展'}
        <span className="block text-zinc-500">來源：{item.latestSource}</span>
        <span className="block font-mono text-zinc-500">
          {item.lastUpdateDate}{idle > 0 ? `（${idle} 天前）` : ''}
        </span>
      </p>
      <Timeline entries={entries} />
      <TrackedItemControls id={item.id} title={item.title} status={item.status} pinned={item.pinned} />
    </li>
  )
}

function ClosedList({ closed }: { closed: readonly TrackedItemWithLatest[] }) {
  if (closed.length === 0) return null
  return (
    <details>
      <summary className="cursor-pointer font-mono text-xs text-zinc-500 hover:text-zinc-400">已結案或剔除（{closed.length}）</summary>
      <ul className="mt-2 space-y-2">
        {closed.map(item => (
          <li key={item.id} className="text-xs leading-relaxed text-zinc-400">
            <span className="text-zinc-300">{item.title}</span>
            <span className="ml-2 font-mono text-zinc-500">
              {item.status === 'active' ? '' : STATUS_LABEL[item.status]} {item.closedDate}
            </span>
            <span className="block text-zinc-500">{item.closeReason}</span>
            <TrackedItemControls id={item.id} title={item.title} status={item.status} pinned={item.pinned} />
          </li>
        ))}
      </ul>
    </details>
  )
}

export function TrackedItemsPanel({ active, closed, timelines, today }: PanelProps) {
  return (
    <div className="bg-zinc-900 rounded p-3 space-y-4">
      {active.length === 0 ? (
        <p className="text-xs text-zinc-400">尚無追蹤項目</p>
      ) : (
        <ul className="space-y-4">
          {active.map(item => (
            <ActiveItem key={item.id} item={item} entries={timelines[item.id] ?? []} today={today} />
          ))}
        </ul>
      )}
      <ClosedList closed={closed} />
      <p className="text-xs leading-relaxed text-zinc-400">
        由每日分析從新聞挑出值得持續關注的事件，達到結案條件或 {STALE_DROP_AFTER_DAYS} 天沒進展就會移出。
        釘選的項目不會被自動剔除，也不會因清單已滿被淘汰；剔除的項目可以從「已結案或剔除」重新開啟。
        只用來掌握狀況，不影響買賣訊號。
      </p>
    </div>
  )
}
