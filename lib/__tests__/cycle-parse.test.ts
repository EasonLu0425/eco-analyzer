import { describe, it, expect } from 'vitest'
import { parseCsv } from '@/lib/cycle/csv'
import { parseFredCsv, toMonthly } from '@/lib/cycle/fred'
import { extractNdcSeries, parseNdcFile, parseNdcMonth } from '@/lib/cycle/ndc'

describe('parseCsv', () => {
  it('handles quotes, escaped quotes, CRLF, BOM and blank lines', () => {
    const text = '﻿"a","b,c"\r\n1,"say ""hi"""\r\n\r\n3,4'
    expect(parseCsv(text)).toEqual([['a', 'b,c'], ['1', 'say "hi"'], ['3', '4']])
  })

  it('keeps empty trailing fields', () => {
    expect(parseCsv('x,y\n1,\n')).toEqual([['x', 'y'], ['1', '']])
  })
})

describe('parseFredCsv', () => {
  it('skips "." and empty observations', () => {
    const text = 'observation_date,ICSA\n2026-01-03,210000\n2026-01-10,.\n2026-01-17,\n2026-01-24,200000\n'
    expect(parseFredCsv(text, 'ICSA')).toEqual([
      { date: '2026-01-03', value: 210000 },
      { date: '2026-01-24', value: 200000 },
    ])
  })

  it('accepts the legacy DATE header', () => {
    expect(parseFredCsv('DATE,UNRATE\n2026-01-01,4.1\n', 'UNRATE')).toEqual([{ date: '2026-01-01', value: 4.1 }])
  })

  it('throws when the header does not match the requested series', () => {
    expect(() => parseFredCsv('observation_date,OTHER\n2026-01-01,1\n', 'ICSA')).toThrow(/Unexpected FRED CSV header/)
    expect(() => parseFredCsv('<html>blocked</html>', 'ICSA')).toThrow()
  })
})

describe('toMonthly', () => {
  const rows = [
    { date: '2026-01-03', value: 10 },
    { date: '2026-01-10', value: 20 },
    { date: '2026-02-07', value: 30 },
  ]

  it('averages within each month', () => {
    expect(toMonthly(rows, 'mean')).toEqual([{ month: '2026-01', value: 15 }, { month: '2026-02', value: 30 }])
  })

  it('takes the last observation of each month', () => {
    expect(toMonthly(rows, 'month')).toEqual([{ month: '2026-01', value: 20 }, { month: '2026-02', value: 30 }])
  })
})

describe('NDC parsing', () => {
  it('converts NDC month codes', () => {
    expect(parseNdcMonth('202609')).toBe('2026-09')
    expect(parseNdcMonth('Date')).toBeNull()
  })

  it('parses numeric cells per column and skips blanks and dashes', () => {
    const text = '"Date","A","B"\n202601,1.5,-\n202602,,2\n'
    const parsed = parseNdcFile(text)
    expect(parsed.get('A')).toEqual([{ month: '2026-01', value: 1.5 }])
    expect(parsed.get('B')).toEqual([{ month: '2026-02', value: 2 }])
  })

  it('extracts configured series and reports the ones missing from the bundle', () => {
    const composite = [
      '"Date","領先指標綜合指數","領先指標不含趨勢指數","同時指標綜合指數","同時指標不含趨勢指數","落後指標綜合指數","落後指標不含趨勢指數","景氣對策信號綜合分數","景氣對策信號"',
      '202601,1,100.5,1,101,1,99,-,-',
      '202602,1,101.5,1,102,1,98,38,紅',
    ].join('\n')
    const { series, missing } = extractNdcSeries({ '景氣指標與燈號.csv': composite })
    expect(series.get('tw-leading')).toEqual([{ month: '2026-01', value: 100.5 }, { month: '2026-02', value: 101.5 }])
    expect(series.get('tw-signal-score')).toEqual([{ month: '2026-02', value: 38 }])
    expect(missing).toContain('tw-export-orders')
    expect(missing).not.toContain('tw-leading')
  })
})
