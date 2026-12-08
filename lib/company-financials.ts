/**
 * Quarterly debt and cash-flow figures for the companies financing the AI build-out, kept by hand
 * in `data/company-financials.json` from their filings. Amounts are in millions of USD.
 *
 * To update after a company reports: append the new period to `quarters`, replace `balance`,
 * `commitments`, `quarterRevenue`, `cloud` and `sources`, and set `nextReport` (or null).
 * Nothing here feeds `signal` or `sentimentScore`. Server only: reads the file system.
 */
import { readFileSync } from 'fs'
import { join } from 'path'
import { z } from 'zod'
import { daysSince, isIsoDate } from './watch-keys'

/** A period older than this with no announced report date means a newer filing should be out. */
const OUTDATED_AFTER_DAYS = 140
const QUARTERS_PER_YEAR = 4
const DEFAULT_PATH = join(process.cwd(), 'data', 'company-financials.json')

const date = z.string().refine(isIsoDate, 'not a calendar date')
const amount = z.number().finite()

const quarterSchema = z.object({
  periodEnd: date,
  months: z.union([z.literal(3), z.literal(9)]),
  ocf: amount,                   // operating cash flow
  capex: amount,                 // positive number; each company's own definition
  customerPrepayments: amount,   // financing-type prepayments included in ocf
})

const companySchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  nextReport: date.nullable(),
  quarters: z.array(quarterSchema).min(1),
  balance: z.object({
    asOf: date,
    cash: amount,                // cash plus marketable securities
    debt: amount,
    priorDebt: z.object({ asOf: date, value: amount }),
  }),
  commitments: z.object({
    leasesNotCommenced: amount.nullable(),
    purchase: amount.nullable(),
    combined: amount.nullable(), // used when a filing only discloses one total
  }),
  quarterRevenue: amount.positive(),
  cloud: z.object({ label: z.string(), revenue: amount.nullable(), growthPct: amount.nullable() }).nullable(),
  note: z.string(),
  sources: z.array(z.object({ label: z.string().min(1), url: z.url({ protocol: /^https$/ }) })).min(1),
})

const fileSchema = z.object({ companies: z.array(companySchema) })

export type CompanyFinancials = z.infer<typeof companySchema>
type Quarter = z.infer<typeof quarterSchema>

export interface CompanySummary extends Omit<CompanyFinancials, 'quarters'> {
  periodEnd: string
  months: Quarter['months']
  ocf: number
  capex: number
  fcf: number
  fcfExPrepayments: number | null
  yearAgoFcf: number | null
  history: { periodEnd: string; months: Quarter['months']; fcf: number }[]
  commitmentsTotal: number | null
  commitmentsToRevenue: number | null
  isCommitmentPartial: boolean
  isOutdated: boolean
}

const hasDuplicates = (values: readonly string[]): boolean => new Set(values).size !== values.length

/** Validate the hand-edited file; throws naming the problem. */
export function parseCompanyFinancials(input: unknown): CompanyFinancials[] {
  const { companies } = fileSchema.parse(input)
  if (hasDuplicates(companies.map(c => c.id))) throw new Error('duplicate company id')
  for (const c of companies) {
    if (hasDuplicates(c.quarters.map(q => q.periodEnd))) throw new Error(`duplicate period for ${c.id}`)
  }
  return companies
}

export function loadCompanyFinancials(path: string = DEFAULT_PATH): CompanyFinancials[] {
  try {
    return parseCompanyFinancials(JSON.parse(readFileSync(path, 'utf-8')))
  } catch (err) {
    throw new Error(`cannot load ${path}: ${err instanceof Error ? err.message : String(err)}`)
  }
}

const freeCashFlow = (q: Quarter): number => q.ocf - q.capex

/** Same month one year earlier and same length, so a quarter is never compared with nine months. */
function yearAgo(quarters: readonly Quarter[], latest: Quarter): Quarter | undefined {
  const month = `${Number(latest.periodEnd.slice(0, 4)) - 1}${latest.periodEnd.slice(4, 7)}`
  return quarters.find(q => q.months === latest.months && q.periodEnd.startsWith(month))
}

function commitmentSummary({ commitments: c, quarterRevenue }: CompanyFinancials) {
  const parts = [c.leasesNotCommenced, c.purchase]
  const known = parts.filter((v): v is number => v !== null)
  const total = c.combined ?? (known.length > 0 ? known.reduce((a, b) => a + b, 0) : null)
  return {
    commitmentsTotal: total,
    commitmentsToRevenue: total === null ? null : total / (quarterRevenue * QUARTERS_PER_YEAR),
    isCommitmentPartial: c.combined === null && known.length < parts.length,
  }
}

export function summarizeCompany(company: CompanyFinancials, today: string): CompanySummary {
  const { quarters, ...rest } = company
  const sorted = [...quarters].sort((a, b) => a.periodEnd.localeCompare(b.periodEnd))
  const latest = sorted[sorted.length - 1]
  const previous = yearAgo(sorted, latest)
  const fcf = freeCashFlow(latest)
  return {
    ...rest,
    periodEnd: latest.periodEnd,
    months: latest.months,
    ocf: latest.ocf,
    capex: latest.capex,
    fcf,
    fcfExPrepayments: latest.customerPrepayments > 0 ? fcf - latest.customerPrepayments : null,
    yearAgoFcf: previous ? freeCashFlow(previous) : null,
    history: sorted.map(q => ({ periodEnd: q.periodEnd, months: q.months, fcf: freeCashFlow(q) })),
    ...commitmentSummary(company),
    isOutdated: company.nextReport !== null
      ? today > company.nextReport
      : daysSince(latest.periodEnd, today) > OUTDATED_AFTER_DAYS,
  }
}
