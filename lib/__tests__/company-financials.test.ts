import { describe, it, expect } from 'vitest'
import {
  loadCompanyFinancials, parseCompanyFinancials, summarizeCompany, type CompanyFinancials,
} from '@/lib/company-financials'

const company = (over: Partial<CompanyFinancials> = {}): CompanyFinancials => ({
  id: 'acme',
  name: 'Acme',
  nextReport: null,
  quarters: [
    { periodEnd: '2025-08-31', months: 3, ocf: 800, capex: 900, customerPrepayments: 0 },
    { periodEnd: '2026-05-31', months: 3, ocf: 1400, capex: 1600, customerPrepayments: 400 },
    { periodEnd: '2026-08-31', months: 3, ocf: 2300, capex: 2800, customerPrepayments: 1100 },
  ],
  balance: { asOf: '2026-08-31', cash: 3700, debt: 12500, priorDebt: { asOf: '2026-05-31', value: 13000 } },
  commitments: { leasesNotCommenced: 28800, purchase: 3400, combined: null },
  quarterRevenue: 1900,
  cloud: null,
  note: '',
  sources: [{ label: '10-Q', url: 'https://www.sec.gov/x.htm' }],
  ...over,
})

const parse = (c: unknown) => parseCompanyFinancials({ companies: [c] })

describe('parseCompanyFinancials', () => {
  it('accepts a complete record', () => {
    expect(parse(company())).toEqual([company()])
  })

  it('rejects impossible dates, unsafe source links and empty history', () => {
    expect(() => parse(company({ nextReport: '2026-02-31' }))).toThrow()
    expect(() => parse(company({ sources: [{ label: 'x', url: 'javascript:alert(1)' }] }))).toThrow()
    expect(() => parse(company({ quarters: [] }))).toThrow()
  })

  it('rejects duplicate companies and duplicate periods', () => {
    expect(() => parseCompanyFinancials({ companies: [company(), company()] })).toThrow(/duplicate/)
    const q = company().quarters[0]
    expect(() => parse(company({ quarters: [q, q] }))).toThrow(/duplicate/)
  })
})

describe('summarizeCompany', () => {
  it('derives free cash flow for the latest period, with and without customer prepayments', () => {
    const s = summarizeCompany(company(), '2026-12-08')
    expect(s.periodEnd).toBe('2026-08-31')
    expect(s.fcf).toBe(-500)
    expect(s.fcfExPrepayments).toBe(-1600)
    expect(s.history.map(h => h.fcf)).toEqual([-100, -200, -500])
  })

  it('omits the ex-prepayment figure when there were none', () => {
    const quarters = [{ periodEnd: '2026-08-31', months: 3 as const, ocf: 10, capex: 4, customerPrepayments: 0 }]
    expect(summarizeCompany(company({ quarters }), '2026-12-08').fcfExPrepayments).toBeNull()
  })

  it('compares with the same-length period one year earlier, whatever the input order', () => {
    const shuffled = [...company().quarters].reverse()
    expect(summarizeCompany(company({ quarters: shuffled }), '2026-12-08').yearAgoFcf).toBe(-100)
  })

  it('has no year-ago figure when that period is missing or has another length', () => {
    const quarters = [
      { periodEnd: '2025-08-31', months: 9 as const, ocf: 1, capex: 0, customerPrepayments: 0 },
      { periodEnd: '2026-08-31', months: 3 as const, ocf: 1, capex: 0, customerPrepayments: 0 },
    ]
    expect(summarizeCompany(company({ quarters }), '2026-12-08').yearAgoFcf).toBeNull()
  })

  it('totals off-balance-sheet commitments against annualised revenue', () => {
    const s = summarizeCompany(company(), '2026-12-08')
    expect(s.commitmentsTotal).toBe(32200)
    expect(s.commitmentsToRevenue).toBeCloseTo(32200 / 7600, 6)
    expect(s.isCommitmentPartial).toBe(false)
  })

  it('marks a total as partial when a component is unknown, and prefers a combined figure', () => {
    const partial = company({ commitments: { leasesNotCommenced: 100, purchase: null, combined: null } })
    expect(summarizeCompany(partial, '2026-12-08')).toMatchObject({ commitmentsTotal: 100, isCommitmentPartial: true })
    const combined = company({ commitments: { leasesNotCommenced: null, purchase: null, combined: 9000 } })
    expect(summarizeCompany(combined, '2026-12-08')).toMatchObject({ commitmentsTotal: 9000, isCommitmentPartial: false })
  })

  it('flags data as outdated once the announced report date has passed', () => {
    const c = company({ nextReport: '2026-12-14' })
    expect(summarizeCompany(c, '2026-12-14').isOutdated).toBe(false)
    expect(summarizeCompany(c, '2026-12-15').isOutdated).toBe(true)
  })

  it('flags data as outdated when the period is too old and no report date is known', () => {
    expect(summarizeCompany(company(), '2027-01-18').isOutdated).toBe(false) // 140 days
    expect(summarizeCompany(company(), '2027-01-19').isOutdated).toBe(true)
  })
})

describe('data/company-financials.json', () => {
  const summaries = () => loadCompanyFinancials().map(c => summarizeCompany(c, '2026-12-08'))

  it('matches the free cash flow reported in the filings', () => {
    expect(Object.fromEntries(summaries().map(s => [s.id, s.fcf]))).toEqual({
      microsoft: 18633, google: -9065, meta: -2120, amazon: -33456, oracle: -5396, anthropic: 5644,
    })
  })

  it('matches the year-ago free cash flow', () => {
    expect(Object.fromEntries(summaries().map(s => [s.id, s.yearAgoFcf]))).toEqual({
      microsoft: 25663, google: 24461, meta: 10625, amazon: 1297, oracle: -362, anthropic: -2135,
    })
  })

  it('throws with the file path when the file cannot be read', () => {
    expect(() => loadCompanyFinancials('/nonexistent/x.json')).toThrow(/nonexistent/)
  })
})
