import type { CycleCategory, CycleStage, Tone } from '@/lib/cycle/types'

/** One hue per indicator category; deliberately different from the buy/hold/avoid signal colours. */
export const CATEGORY_COLOR: Record<CycleCategory, string> = {
  leading: '#22d3ee',
  coincident: '#a78bfa',
  lagging: '#fb923c',
}

export const TONE_CLASS: Record<Tone, string> = {
  bullish: 'text-buy',
  bearish: 'text-avoid',
  flat: 'text-dim',
}

export const TONE_LABEL: Record<Tone, string> = {
  bullish: '偏利多',
  bearish: '偏利空',
  flat: '持平',
}

export const STAGE_CLASS: Record<CycleStage, string> = {
  recovery: 'text-buy',
  expansion: 'text-buy',
  slowdown: 'text-hold',
  contraction: 'text-avoid',
}

const LARGE_NUMBER = 1000
const TWO_DECIMALS_BELOW = 10

/** Compact display for index levels, rates and counts alike. */
export function formatValue(value: number, unit = ''): string {
  const abs = Math.abs(value)
  const text =
    abs >= LARGE_NUMBER
      ? value.toLocaleString('en-US', { maximumFractionDigits: 0 })
      : value.toFixed(abs < TWO_DECIMALS_BELOW ? 2 : 1)
  return unit === '%' ? `${text}%` : unit ? `${text} ${unit}` : text
}

export function formatSigned(value: number): string {
  const abs = Math.abs(value)
  const text = abs >= LARGE_NUMBER ? Math.abs(value).toLocaleString('en-US', { maximumFractionDigits: 0 }) : abs.toFixed(abs < TWO_DECIMALS_BELOW ? 2 : 1)
  return `${value >= 0 ? '+' : '−'}${text}`
}
