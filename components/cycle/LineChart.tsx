import { addMonths } from '@/lib/cycle/series'
import type { MonthPoint } from '@/lib/cycle/types'
import { formatValue } from './style'

export interface ChartSeries {
  id: string
  label: string
  color: string
  points: readonly MonthPoint[]
}

interface LineChartProps {
  series: readonly ChartSeries[]
  ariaLabel: string
  /** Chart height in SVG units (width is fixed at 600 and scales with the container). */
  height?: number
  /** Horizontal reference line, e.g. the 100 trend line. */
  baseline?: number
  /** Axis labels and gridlines; off for sparklines. */
  showAxes?: boolean
  /** Invisible hover targets with native tooltips on every point. */
  showTooltips?: boolean
}

const WIDTH = 600
const AXIS_PAD = { top: 10, right: 14, bottom: 22, left: 44 }
const SPARK_PAD = { top: 6, right: 6, bottom: 6, left: 6 }
const Y_PADDING_RATIO = 0.08
const Y_TICK_COUNT = 4
const X_LABEL_EVERY_YEARS = 2
const LINE_WIDTH = 1.8
const END_DOT_RADIUS = 3
const HIT_RADIUS = 5

function monthRange(series: readonly ChartSeries[]): string[] {
  const months = series.flatMap(s => s.points.map(p => p.month))
  if (months.length === 0) return []
  const first = months.reduce((a, b) => (a < b ? a : b))
  const last = months.reduce((a, b) => (a > b ? a : b))
  const out: string[] = []
  for (let m = first; m <= last; m = addMonths(m, 1)) out.push(m)
  return out
}

const NICE_STEPS = [1, 2, 5, 10] as const
const TICK_EPSILON = 1e-9

/** Round-number gridline values inside [min, max] (steps of 1, 2, 5 × 10^k). */
function niceTicks(min: number, max: number, target: number): number[] {
  const rough = (max - min) / Math.max(target - 1, 1)
  const magnitude = 10 ** Math.floor(Math.log10(rough))
  const step = (NICE_STEPS.find(s => rough / magnitude <= s) ?? 10) * magnitude
  const ticks: number[] = []
  for (let t = Math.ceil(min / step) * step; t <= max + step * TICK_EPSILON; t += step) ticks.push(Number(t.toFixed(10)))
  return ticks
}

const formatTick = (t: number): string => (Number.isInteger(t) ? t.toLocaleString('en-US') : formatValue(t))

function valueRange(series: readonly ChartSeries[], baseline?: number): [number, number] {
  const values = [...series.flatMap(s => s.points.map(p => p.value)), ...(baseline === undefined ? [] : [baseline])]
  const min = Math.min(...values)
  const max = Math.max(...values)
  const pad = (max - min || 1) * Y_PADDING_RATIO
  return [min - pad, max + pad]
}

export function LineChart({ series, ariaLabel, height = 220, baseline, showAxes = false, showTooltips = false }: LineChartProps) {
  const months = monthRange(series)
  if (months.length === 0) return null

  const pad = showAxes ? AXIS_PAD : SPARK_PAD
  const innerW = WIDTH - pad.left - pad.right
  const innerH = height - pad.top - pad.bottom
  const [yMin, yMax] = valueRange(series, baseline)
  const indexOf = new Map(months.map((m, i) => [m, i]))
  const x = (i: number): number => pad.left + (months.length === 1 ? innerW / 2 : (i / (months.length - 1)) * innerW)
  const y = (v: number): number => pad.top + (1 - (v - yMin) / (yMax - yMin)) * innerH

  const pathFor = (points: readonly MonthPoint[]): string => {
    let d = ''
    let prev = -2
    for (const p of points) {
      const i = indexOf.get(p.month)
      if (i === undefined) continue
      d += `${d && i === prev + 1 ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`
      prev = i
    }
    return d
  }

  const yTicks = niceTicks(yMin, yMax, Y_TICK_COUNT)
  const xTicks = months.filter(m => m.endsWith('-01') && Number(m.slice(0, 4)) % X_LABEL_EVERY_YEARS === 0)

  return (
    <svg viewBox={`0 0 ${WIDTH} ${height}`} className="w-full" role="img" aria-label={ariaLabel}>
      {showAxes && yTicks.map(t => (
        <g key={t} className="text-ghost">
          <line x1={pad.left} x2={WIDTH - pad.right} y1={y(t)} y2={y(t)} stroke="currentColor" strokeOpacity="0.25" strokeWidth="0.5" />
          <text x={pad.left - 6} y={y(t) + 3} textAnchor="end" fontSize="10" fill="currentColor" fontFamily="var(--font-geist-mono)">
            {formatTick(t)}
          </text>
        </g>
      ))}
      {showAxes && xTicks.map(m => (
        <text key={m} x={x(indexOf.get(m) as number)} y={height - 6} textAnchor="middle" fontSize="10" className="text-ghost" fill="currentColor" fontFamily="var(--font-geist-mono)">
          {m.slice(0, 4)}
        </text>
      ))}
      {baseline !== undefined && (
        <line x1={pad.left} x2={WIDTH - pad.right} y1={y(baseline)} y2={y(baseline)} stroke="currentColor" className="text-dim" strokeDasharray="4 4" strokeWidth="0.8" />
      )}
      {series.map(s => {
        const last = s.points.at(-1)
        return (
          <g key={s.id}>
            <path d={pathFor(s.points)} fill="none" stroke={s.color} strokeWidth={LINE_WIDTH} strokeLinecap="round" strokeLinejoin="round" />
            {last && indexOf.has(last.month) && <circle cx={x(indexOf.get(last.month) as number)} cy={y(last.value)} r={END_DOT_RADIUS} fill={s.color} />}
            {showTooltips && s.points.map(p => (
              <circle key={p.month} cx={x(indexOf.get(p.month) as number)} cy={y(p.value)} r={HIT_RADIUS} fill="transparent">
                <title>{`${s.label} ${p.month}：${formatValue(p.value)}`}</title>
              </circle>
            ))}
          </g>
        )
      })}
    </svg>
  )
}
