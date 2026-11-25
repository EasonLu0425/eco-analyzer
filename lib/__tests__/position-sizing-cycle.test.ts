import { describe, it, expect } from 'vitest'
import { SIZING, suggestAllocation, type MarketContext, type SizingInput } from '@/lib/position-sizing'

const upNormal: MarketContext = { signal: 'buy', aboveMa200: true, ma60Rising: true, volPercentile: 0.5 }

const input = (market: MarketContext): SizingInput => ({
  market,
  cash: 100_000,
  positions: [{ ticker: '0050.TW', shares: 0, avgCost: 0, price: 100 }],
})

const baseline = suggestAllocation(input(upNormal))

describe('business-cycle factor', () => {
  it('adds no factor when the caller does not supply a stage', () => {
    expect(baseline.factors.map(f => f.label)).not.toContain('景氣階段')
  })

  it('lowers the target only in the slowdown stage', () => {
    const slowdown = suggestAllocation(input({ ...upNormal, cycleStage: 'slowdown' }))
    expect(slowdown.targetExposure).toBeCloseTo(baseline.targetExposure + SIZING.cycleAdjust.slowdown, 6)
    expect(slowdown.factors.find(f => f.label === '景氣階段')).toMatchObject({ delta: SIZING.cycleAdjust.slowdown })
  })

  it('leaves the target unchanged in the other stages, including contraction', () => {
    for (const stage of ['recovery', 'expansion', 'contraction'] as const) {
      const a = suggestAllocation(input({ ...upNormal, cycleStage: stage }))
      expect(a.targetExposure).toBeCloseTo(baseline.targetExposure, 6)
      expect(a.factors.find(f => f.label === '景氣階段')?.delta).toBe(0)
    }
  })

  it('never raises exposure (de-risk only)', () => {
    expect(Object.values(SIZING.cycleAdjust).every(delta => delta <= 0)).toBe(true)
  })

  it('treats a missing or stale stage as neutral and says so', () => {
    const a = suggestAllocation(input({ ...upNormal, cycleStage: null }))
    expect(a.targetExposure).toBeCloseTo(baseline.targetExposure, 6)
    expect(a.notes.some(n => n.includes('景氣階段'))).toBe(true)
  })

  it('keeps factors summing to the target so the advice stays explainable', () => {
    const a = suggestAllocation(input({ ...upNormal, cycleStage: 'slowdown' }))
    expect(a.factors.reduce((s, f) => s + f.delta, 0)).toBeCloseTo(a.targetExposure, 6)
  })
})
