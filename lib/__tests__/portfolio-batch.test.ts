import { describe, it, expect } from 'vitest'
import { MAX_BATCH_HOLDINGS, normalizeTicker, parseHoldingsBatch, validateHoldingDrafts } from '@/lib/portfolio'

describe('normalizeTicker', () => {
  it.each([
    ['2330', '2330.TW'],
    [' 0050 ', '0050.TW'],
    ['00632r', '00632R.TW'],
    ['6488.two', '6488.TWO'],
    ['2330.TW', '2330.TW'],
    ['abc', 'ABC'],
  ])('%j -> %j', (raw, expected) => {
    expect(normalizeTicker(raw)).toBe(expected)
  })
})

const draft = (id: number, ticker: string, shares: string, cost = '') => ({ id, ticker, shares, cost })

describe('validateHoldingDrafts', () => {
  it('turns filled rows into holdings and skips fully blank rows', () => {
    const { holdings, errors } = validateHoldingDrafts([
      draft(1, '2330', '1,000', '580'),
      draft(2, '', '', ''),
      draft(3, ' 6488.two ', '100', '450.5'),
      draft(4, '00878', '0'),
    ])
    expect(errors).toEqual({})
    expect(holdings).toEqual([
      { ticker: '2330.TW', shares: 1000, avgCost: 580 },
      { ticker: '6488.TWO', shares: 100, avgCost: 450.5 },
      { ticker: '00878.TW', shares: 0, avgCost: 0 },
    ])
  })

  it('reports each bad row by its id and keeps the good ones', () => {
    const { holdings, errors } = validateHoldingDrafts([
      draft(1, '2330', '1000', '580'),
      draft(2, '2317', '1000'),
      draft(3, 'foo', '1', '1'),
      draft(4, '2454', '1.5', '100'),
      draft(5, '', '10', ''),
    ])
    expect(holdings).toEqual([{ ticker: '2330.TW', shares: 1000, avgCost: 580 }])
    expect(errors[2]).toMatch(/成本/)
    expect(errors[3]).toMatch(/代號/)
    expect(errors[4]).toMatch(/股數/)
    expect(errors[5]).toMatch(/代號/)
    expect(errors[1]).toBeUndefined()
  })

  it('flags a repeated ticker on the later row, even written differently', () => {
    const { holdings, errors } = validateHoldingDrafts([draft(1, '2330', '1000', '580'), draft(2, '2330.tw', '10', '600')])
    expect(holdings).toHaveLength(1)
    expect(errors).toEqual({ 2: '2330.TW 重複了，同一檔只能一列' })
  })

  it('returns nothing for an all-blank form', () => {
    expect(validateHoldingDrafts([draft(1, ' ', '', '')])).toEqual({ holdings: [], errors: {} })
  })
})

describe('parseHoldingsBatch', () => {
  it('validates every entry', () => {
    expect(parseHoldingsBatch([
      { ticker: '2330.TW', shares: 1000, avgCost: 580 },
      { ticker: '0050.TW', shares: 0 },
    ])).toEqual([
      { ticker: '2330.TW', shares: 1000, avgCost: 580 },
      { ticker: '0050.TW', shares: 0, avgCost: 0 },
    ])
  })

  it('names the bad entry', () => {
    expect(() => parseHoldingsBatch([{ ticker: '2330.TW', shares: 1, avgCost: 1 }, { ticker: '2330', shares: 1, avgCost: 1 }]))
      .toThrow(/第 2 筆：代號/)
  })

  it.each([[[]], [{}], ['x'], [null]])('rejects %j', v => {
    expect(() => parseHoldingsBatch(v)).toThrow(/空/)
  })

  it('rejects duplicates and oversize lists', () => {
    const row = { ticker: '2330.TW', shares: 1, avgCost: 1 }
    expect(() => parseHoldingsBatch([row, row])).toThrow(/重複/)
    expect(() => parseHoldingsBatch(Array.from({ length: MAX_BATCH_HOLDINGS + 1 }, () => row))).toThrow(/最多/)
  })
})
