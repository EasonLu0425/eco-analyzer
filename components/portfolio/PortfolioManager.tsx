'use client'

import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { normalizeTicker, type Position } from '@/lib/portfolio'
import { twd } from './format'
import { HoldingsSection, type HoldingRow } from './HoldingsSection'
import { BTN, FIELD, LABEL } from './styles'

export interface TradeRow {
  id: number
  date: string
  ticker: string
  side: 'buy' | 'sell'
  shares: number
  price: number
  fee: number
}

interface Props {
  cash: number
  holdings: HoldingRow[]
  trades: TradeRow[]
  tickers: readonly string[]
}

/** Fixed to Taipei time so server render and browser agree on the date (no hydration mismatch). */
const localToday = (): string => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Taipei' })

interface SendResult {
  error: string | null
  data: unknown
}

async function send(method: string, url: string, body?: unknown): Promise<SendResult> {
  try {
    const res = await fetch(url, {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const json = await res.json().catch(() => null)
    if (res.ok && json?.success) return { error: null, data: json.data }
    return { error: json?.error ?? `請求失敗（${res.status}）`, data: null }
  } catch {
    return { error: '網路錯誤，請稍後再試', data: null }
  }
}

/** Tickers the holdings API could not find a price for (from its `missingQuotes` field). */
function missingQuotes(data: unknown): string[] {
  const list = (data as { missingQuotes?: unknown } | null)?.missingQuotes
  return Array.isArray(list) ? list.filter((t): t is string => typeof t === 'string') : []
}

type Message = { kind: 'ok' | 'warn' | 'error'; text: string }

const MESSAGE_COLOR: Record<Message['kind'], string> = {
  ok: 'text-emerald-400',
  warn: 'text-amber-400',
  error: 'text-rose-400',
}

/** Success message for a holdings save, or a warning naming tickers that got no price. */
function holdingsSaved(count: number, data: unknown): Message {
  const missing = missingQuotes(data)
  const saved = `已儲存 ${count} 筆庫存（不影響預算）`
  if (missing.length === 0) return { kind: 'ok', text: saved }
  return { kind: 'warn', text: `${saved}；查不到報價：${missing.join('、')}（上櫃股請改用 .TWO，或確認代號）` }
}

export function PortfolioManager({ cash, holdings, trades, tickers }: Props) {
  const router = useRouter()
  const [message, setMessage] = useState<Message | null>(null)
  const [busy, setBusy] = useState(false)

  const [amount, setAmount] = useState('')
  const [tTicker, setTTicker] = useState(tickers[0] ?? '')
  const [tSide, setTSide] = useState<'buy' | 'sell'>('buy')
  const [tShares, setTShares] = useState('')
  const [tPrice, setTPrice] = useState('')
  const [tFee, setTFee] = useState('')
  const [tDate, setTDate] = useState(localToday)

  /** Runs a request; returns true on success. `success` may depend on the response data. */
  async function run(action: () => Promise<SendResult>, success: string | ((data: unknown) => Message), after?: () => void): Promise<boolean> {
    setBusy(true)
    setMessage(null)
    const { error, data } = await action()
    setBusy(false)
    if (error) {
      setMessage({ kind: 'error', text: error })
      return false
    }
    setMessage(typeof success === 'string' ? { kind: 'ok', text: success } : success(data))
    after?.()
    router.refresh()
    return true
  }

  const num = (v: string): number => (v.trim() === '' ? Number.NaN : Number(v))

  const budget = (mode: 'set' | 'add' | 'sub') => {
    const value = num(amount)
    const request = mode === 'set'
      ? () => send('PUT', '/api/portfolio/budget', { amount: value })
      : () => send('POST', '/api/portfolio/budget', { delta: mode === 'add' ? value : -value })
    return run(request, '預算已更新', () => setAmount(''))
  }

  const saveHoldings = (holdings: Position[]) =>
    run(() => send('PUT', '/api/portfolio/holdings', holdings), data => holdingsSaved(holdings.length, data))

  const saveTrade = (e: FormEvent) => {
    e.preventDefault()
    return run(
      () => send('POST', '/api/portfolio/trades', {
        ticker: normalizeTicker(tTicker), side: tSide, shares: num(tShares), price: num(tPrice), fee: tFee.trim() === '' ? 0 : num(tFee), date: tDate,
      }),
      data => {
        const missing = missingQuotes(data)
        const text = '交易已記錄，庫存與預算已同步更新'
        return missing.length === 0
          ? { kind: 'ok', text }
          : { kind: 'warn', text: `${text}；查不到 ${missing.join('、')} 的報價（上櫃股請改用 .TWO）` }
      },
      () => { setTShares(''); setTPrice(''); setTFee('') },
    )
  }

  const removeHolding = (ticker: string) => {
    if (!window.confirm(`移除 ${ticker}？股數與成本會被刪除，預算不會變動。`)) return
    run(() => send('DELETE', `/api/portfolio/holdings?ticker=${encodeURIComponent(ticker)}`), `已移除 ${ticker}`)
  }

  return (
    <div className="space-y-10">
      <datalist id="tickers">{tickers.map(t => <option key={t} value={t} />)}</datalist>

      <div role="status" aria-live="polite" className="min-h-5">
        {message && (
          <p className={`font-mono text-xs ${MESSAGE_COLOR[message.kind]}`}>{message.text}</p>
        )}
      </div>

      <section aria-labelledby="budget-h" className="space-y-3">
        <h2 id="budget-h" className="font-mono text-xs text-ghost">預算（可動用的現金）</h2>
        <p className="font-mono text-2xl text-ink">{twd(cash)}</p>
        <div className="flex flex-wrap items-end gap-2">
          <div className="w-44">
            <label htmlFor="amount" className={LABEL}>金額（NT$）</label>
            <input id="amount" inputMode="decimal" className={FIELD} value={amount} onChange={e => setAmount(e.target.value)} placeholder="100000" />
          </div>
          <button type="button" className={BTN} disabled={busy} onClick={() => budget('add')}>增加</button>
          <button type="button" className={BTN} disabled={busy} onClick={() => budget('sub')}>減少</button>
          <button type="button" className={BTN} disabled={busy} onClick={() => budget('set')}>設定為這個金額</button>
        </div>
      </section>

      <HoldingsSection holdings={holdings} isBusy={busy} onSave={saveHoldings} onRemove={removeHolding} />

      <section aria-labelledby="trade-h" className="space-y-3">
        <h2 id="trade-h" className="font-mono text-xs text-ghost">記錄一筆買賣</h2>
        <form onSubmit={saveTrade} className="grid grid-cols-2 items-end gap-2 sm:grid-cols-6">
          <div>
            <label htmlFor="t-ticker" className={LABEL}>代號</label>
            <input id="t-ticker" list="tickers" required className={FIELD} value={tTicker} onChange={e => setTTicker(e.target.value)} />
          </div>
          <div>
            <label htmlFor="t-side" className={LABEL}>方向</label>
            <select id="t-side" className={FIELD} value={tSide} onChange={e => setTSide(e.target.value as 'buy' | 'sell')}>
              <option value="buy">買進</option>
              <option value="sell">賣出</option>
            </select>
          </div>
          <div>
            <label htmlFor="t-shares" className={LABEL}>股數</label>
            <input id="t-shares" inputMode="numeric" required className={FIELD} value={tShares} onChange={e => setTShares(e.target.value)} />
          </div>
          <div>
            <label htmlFor="t-price" className={LABEL}>成交價</label>
            <input id="t-price" inputMode="decimal" required className={FIELD} value={tPrice} onChange={e => setTPrice(e.target.value)} />
          </div>
          <div>
            <label htmlFor="t-fee" className={LABEL}>手續費（選填）</label>
            <input id="t-fee" inputMode="decimal" className={FIELD} value={tFee} onChange={e => setTFee(e.target.value)} placeholder="0" />
          </div>
          <div>
            <label htmlFor="t-date" className={LABEL}>日期</label>
            <input id="t-date" type="date" required className={FIELD} value={tDate} onChange={e => setTDate(e.target.value)} />
          </div>
          <button type="submit" className={`${BTN} col-span-2 sm:col-span-1`} disabled={busy}>記錄交易</button>
        </form>
        <p className="text-xs text-zinc-500">買進會扣預算、賣出會加預算，並自動更新股數與平均成本（含手續費）。</p>

        {trades.length > 0 && (
          <table className="w-full font-mono text-xs text-zinc-400">
            <caption className="sr-only">最近的交易紀錄</caption>
            <thead>
              <tr className="text-left text-zinc-600">
                <th scope="col" className="py-1 font-normal">日期</th>
                <th scope="col" className="font-normal">代號</th>
                <th scope="col" className="font-normal">方向</th>
                <th scope="col" className="text-right font-normal">股數</th>
                <th scope="col" className="text-right font-normal">成交價</th>
                <th scope="col" className="text-right font-normal">手續費</th>
              </tr>
            </thead>
            <tbody>
              {trades.map(t => (
                <tr key={t.id} className="border-t border-zinc-800">
                  <td className="py-1">{t.date}</td>
                  <td>{t.ticker}</td>
                  <td className={t.side === 'buy' ? 'text-emerald-400' : 'text-amber-400'}>{t.side === 'buy' ? '買進' : '賣出'}</td>
                  <td className="text-right">{t.shares.toLocaleString('en-US')}</td>
                  <td className="text-right">{t.price}</td>
                  <td className="text-right">{t.fee}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  )
}
