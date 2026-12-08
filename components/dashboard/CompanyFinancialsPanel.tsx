import type { ReactNode } from 'react'
import type { CompanySummary } from '@/lib/company-financials'

const MILLIONS_PER_YI = 100 // 1 億美元 = 100 million USD

/** Millions of USD shown as 億美元; unknown values as a dash. */
const yi = (millions: number | null): string =>
  millions === null ? '—' : Math.round(millions / MILLIONS_PER_YI).toLocaleString('en-US')

const signedYi = (millions: number | null): string =>
  millions !== null && millions > 0 ? `+${yi(millions)}` : yi(millions)

const flowColor = (v: number | null): string =>
  v === null ? 'text-zinc-500' : v < 0 ? 'text-rose-400' : 'text-emerald-400'

/** 2026-09-30 → 26/09, noting when the period is not a single quarter. */
const period = (periodEnd: string, months: number): string =>
  `${periodEnd.slice(2, 4)}/${periodEnd.slice(5, 7)}${months === 3 ? '' : `（${months}個月）`}`

function Table({ caption, headings, children }: { caption: string; headings: readonly string[]; children: ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full whitespace-nowrap text-right font-mono text-xs text-zinc-300">
        <caption className="mb-2 text-left text-zinc-400">{caption}</caption>
        <thead className="text-zinc-500">
          <tr>
            {headings.map((h, i) => (
              <th key={h} scope="col" className={`px-2 py-1 font-normal ${i === 0 ? 'text-left' : ''}`}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-800">{children}</tbody>
      </table>
    </div>
  )
}

function Name({ company }: { company: CompanySummary }) {
  return (
    <th scope="row" className="px-2 py-1 text-left font-normal text-zinc-200">
      {company.name}
      {company.isOutdated && <span className="ml-2 text-amber-400">待更新</span>}
      {!company.isOutdated && company.nextReport && (
        <span className="ml-2 text-zinc-500">下次財報 {company.nextReport.slice(5)}</span>
      )}
    </th>
  )
}

function CashRow({ c }: { c: CompanySummary }) {
  return (
    <tr>
      <Name company={c} />
      <td className="px-2">{period(c.periodEnd, c.months)}</td>
      <td className="px-2">{yi(c.ocf)}</td>
      <td className="px-2">{yi(c.capex)}</td>
      <td className={`px-2 ${flowColor(c.fcf)}`}>
        {signedYi(c.fcf)}
        {c.fcfExPrepayments !== null && (
          <span className="block text-zinc-500">扣預付款 {signedYi(c.fcfExPrepayments)}</span>
        )}
      </td>
      <td className={`px-2 ${flowColor(c.yearAgoFcf)}`}>{signedYi(c.yearAgoFcf)}</td>
      <td className="px-2">{yi(c.balance.debt)}</td>
      <td className="px-2 text-zinc-500">
        {yi(c.balance.priorDebt.value)}（{period(c.balance.priorDebt.asOf, 3)}）
      </td>
      <td className="px-2">{yi(c.balance.cash)}</td>
    </tr>
  )
}

function CommitmentRow({ c }: { c: CompanySummary }) {
  const { commitments, cloud } = c
  const ratio = c.commitmentsToRevenue
  return (
    <tr>
      <Name company={c} />
      {commitments.combined !== null ? (
        <td className="px-2 text-center" colSpan={2}>合計 {yi(commitments.combined)}</td>
      ) : (
        <>
          <td className="px-2">{yi(commitments.leasesNotCommenced)}</td>
          <td className="px-2">{yi(commitments.purchase)}</td>
        </>
      )}
      <td className="px-2">{ratio === null ? '—' : `${c.isCommitmentPartial ? '≥' : ''}${ratio.toFixed(1)} 倍`}</td>
      <td className="px-2">{cloud ? `${cloud.label} ${yi(cloud.revenue)}` : '—'}</td>
      <td className="px-2">{cloud?.growthPct != null ? `${cloud.growthPct}%` : '—'}</td>
    </tr>
  )
}

function CompanyNotes({ c }: { c: CompanySummary }) {
  return (
    <li className="text-xs leading-relaxed text-zinc-500">
      <span className="text-zinc-400">{c.name}</span>：{c.note}
      <span className="block font-mono">
        自由現金流歷期 {c.history.map(h => `${period(h.periodEnd, h.months)} ${signedYi(h.fcf)}`).join(' · ')}
      </span>
      <span className="block">
        來源：
        {c.sources.map(s => (
          <a key={s.url} href={s.url} target="_blank" rel="noopener noreferrer" className="mr-2 underline hover:text-zinc-300">
            {s.label}
          </a>
        ))}
      </span>
    </li>
  )
}

/** `companies` is null when the data file could not be loaded. */
export function CompanyFinancialsPanel({ companies }: { companies: readonly CompanySummary[] | null }) {
  if (!companies) {
    return <p className="text-xs text-amber-400">財報資料讀取失敗，詳見伺服器日誌。</p>
  }
  return (
    <div className="bg-zinc-900 rounded p-3 space-y-4">
      <Table
        caption="債務與現金流（億美元）"
        headings={['公司', '期末', '營業現金流', '資本支出', '自由現金流', '去年同期', '債務', '前期債務', '現金＋短投']}
      >
        {companies.map(c => <CashRow key={c.id} c={c} />)}
      </Table>
      <Table
        caption="帳外承諾與 AI／雲端替代指標（億美元）"
        headings={['公司', '未起租租約', '採購承諾', '承諾÷年化營收', '部門季營收', '年增']}
      >
        {companies.map(c => <CommitmentRow key={c.id} c={c} />)}
      </Table>
      <details>
        <summary className="cursor-pointer font-mono text-xs text-zinc-500 hover:text-zinc-400">各公司定義、歷期與來源</summary>
        <ul className="mt-2 space-y-2">
          {companies.map(c => <CompanyNotes key={c.id} c={c} />)}
        </ul>
      </details>
      <p className="text-xs leading-relaxed text-zinc-400">
        各公司沒有單獨揭露 AI 部位的債務與現金流，雲端營收含非 AI 業務。承諾分多年支付、各家定義不同，只能比量級。
        資料手動維護於 data/company-financials.json，財報公布後才會變動；不影響每日訊號。
      </p>
    </div>
  )
}
