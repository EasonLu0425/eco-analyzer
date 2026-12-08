'use client'

import { useState, type FormEvent } from 'react'
import { normalizeTicker, validateHoldingDrafts, type HoldingDraft, type Position } from '@/lib/portfolio'
import { px, signedPct, twd } from './format'
import { BTN, FIELD } from './styles'

export interface HoldingRow {
  ticker: string
  shares: number
  avgCost: number
  price: number | null
  marketValue: number | null
  pnl: number | null
  pnlPct: number | null
}

type Props = {
  holdings: HoldingRow[]
  isBusy: boolean
  /** Resolves true when saved, so the form can be cleared. */
  onSave: (holdings: Position[]) => Promise<boolean>
  onRemove: (ticker: string) => void
}

const INITIAL_ROWS = 3

/** Row keys only; never rendered into the DOM, so server and client counters need not agree. */
let draftSeq = 0
const blankDraft = (): HoldingDraft => ({ id: ++draftSeq, ticker: '', shares: '', cost: '' })
const blankDrafts = (n: number): HoldingDraft[] => Array.from({ length: n }, blankDraft)

const isBlank = (d: HoldingDraft): boolean => d.ticker === '' && d.shares === '' && d.cost === ''

/** Puts a saved holding into the form: onto its existing row, else the first blank row, else a new row. */
function withHolding(rows: readonly HoldingDraft[], h: HoldingRow): HoldingDraft[] {
  const values = { ticker: h.ticker, shares: String(h.shares), cost: h.shares > 0 ? String(h.avgCost) : '' }
  const target = rows.find(r => normalizeTicker(r.ticker) === h.ticker) ?? rows.find(isBlank)
  if (!target) return [...rows, { ...blankDraft(), ...values }]
  return rows.map(r => (r.id === target.id ? { ...r, ...values } : r))
}

function HoldingList({ holdings, isBusy, onEdit, onRemove }: {
  holdings: HoldingRow[]
  isBusy: boolean
  onEdit: (h: HoldingRow) => void
  onRemove: (ticker: string) => void
}) {
  if (holdings.length === 0) {
    return <p className="text-sm text-dim">還沒有庫存。在下面一列填一檔，填完按「全部儲存」。</p>
  }
  return (
    <ul className="divide-y divide-zinc-800 rounded bg-zinc-900">
      {holdings.map(h => (
        <li key={h.ticker} className="grid grid-cols-1 gap-2 p-3 sm:grid-cols-[6rem_1fr_auto] sm:items-center">
          <span className="font-mono text-sm text-zinc-200">{h.ticker}</span>
          <span className="font-mono text-xs leading-relaxed text-zinc-400">
            {h.shares.toLocaleString('en-US')} 股 · 成本 {h.avgCost || '—'}
            {h.price != null ? <> · 現價 {px(h.price)}</> : <span className="text-amber-400"> · 尚無報價</span>}
            {h.marketValue != null && <> · 市值 {twd(h.marketValue)}</>}
            {h.pnl != null && h.pnlPct != null && (
              <span className={h.pnl >= 0 ? 'text-emerald-400' : 'text-rose-400'}> · 損益 {twd(h.pnl)}（{signedPct(h.pnlPct)}）</span>
            )}
          </span>
          <span className="flex gap-2">
            <button type="button" className={BTN} aria-label={`編輯 ${h.ticker}`} onClick={() => onEdit(h)}>編輯</button>
            <button type="button" className={BTN} aria-label={`移除 ${h.ticker}`} disabled={isBusy} onClick={() => onRemove(h.ticker)}>移除</button>
          </span>
        </li>
      ))}
    </ul>
  )
}

export function HoldingsSection({ holdings, isBusy, onSave, onRemove }: Props) {
  const [rows, setRows] = useState<HoldingDraft[]>(() => blankDrafts(INITIAL_ROWS))
  const [errors, setErrors] = useState<Record<number, string>>({})
  const [formError, setFormError] = useState<string | null>(null)

  const update = (id: number, field: 'ticker' | 'shares' | 'cost', value: string) =>
    setRows(rs => rs.map(r => (r.id === id ? { ...r, [field]: value } : r)))
  const addRow = () => setRows(rs => [...rs, blankDraft()])
  const removeDraft = (id: number) => setRows(rs => (rs.length === 1 ? [blankDraft()] : rs.filter(r => r.id !== id)))
  const edit = (h: HoldingRow) => setRows(rs => withHolding(rs, h))

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    const { holdings: valid, errors: rowErrors } = validateHoldingDrafts(rows)
    setErrors(rowErrors)
    const hasRowErrors = Object.keys(rowErrors).length > 0
    setFormError(!hasRowErrors && valid.length === 0 ? '至少填一列' : null)
    if (hasRowErrors || valid.length === 0) return
    if (await onSave(valid)) setRows(blankDrafts(INITIAL_ROWS))
  }

  return (
    <section aria-labelledby="holdings-h" className="space-y-3">
      <h2 id="holdings-h" className="font-mono text-xs text-ghost">庫存與成本</h2>
      <HoldingList holdings={holdings} isBusy={isBusy} onEdit={edit} onRemove={onRemove} />

      <form onSubmit={handleSubmit} className="space-y-2" noValidate>
        <div aria-hidden="true" className="grid grid-cols-[1fr_1fr_1fr_2rem] gap-2 font-mono text-[10px] text-zinc-500">
          <span>代號</span><span>持有股數</span><span>平均成本（每股）</span><span />
        </div>
        {rows.map((r, i) => (
          <div key={r.id}>
            <div className="grid grid-cols-[1fr_1fr_1fr_2rem] gap-2">
              <input
                list="tickers" aria-label={`第 ${i + 1} 列代號`} className={FIELD} placeholder="2330"
                value={r.ticker} onChange={e => update(r.id, 'ticker', e.target.value)} aria-invalid={r.id in errors}
              />
              <input
                inputMode="numeric" aria-label={`第 ${i + 1} 列持有股數`} className={FIELD} placeholder="1000"
                value={r.shares} onChange={e => update(r.id, 'shares', e.target.value)} aria-invalid={r.id in errors}
              />
              <input
                inputMode="decimal" aria-label={`第 ${i + 1} 列平均成本`} className={FIELD} placeholder="580"
                value={r.cost} onChange={e => update(r.id, 'cost', e.target.value)} aria-invalid={r.id in errors}
              />
              <button
                type="button" aria-label={`刪除第 ${i + 1} 列`} onClick={() => removeDraft(r.id)}
                className="rounded font-mono text-sm text-zinc-500 hover:bg-zinc-800 hover:text-zinc-200"
              >×</button>
            </div>
            {errors[r.id] && <p role="alert" className="mt-1 font-mono text-xs text-rose-400">第 {i + 1} 列：{errors[r.id]}</p>}
          </div>
        ))}
        {formError && <p role="alert" className="font-mono text-xs text-rose-400">{formError}</p>}
        <div className="flex gap-2">
          <button type="button" className={BTN} onClick={addRow}>＋ 新增一列</button>
          <button type="submit" className={BTN} disabled={isBusy}>全部儲存</button>
        </div>
      </form>
      <p className="text-xs text-zinc-500">
        代號只打數字就好（上市）；上櫃股請加 .TWO，例如 6488.TWO。股數填 0 代表只關注。已存在的代號會被覆蓋；不會動到預算。
      </p>
    </section>
  )
}
