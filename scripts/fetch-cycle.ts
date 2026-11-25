/**
 * Collect business-cycle indicators for the /cycle page:
 *  - Taiwan official leading / coincident / lagging indexes + their components (國發會 景氣指標及燈號,
 *    open data on data.gov.tw), plus the 景氣對策信號 score
 *  - US series from FRED (no API key needed for the public CSV download)
 *
 * Stored in `macro_series` as `cycle:<id>`, dated by OBSERVATION month (first of the month). Consumers apply the
 * publication lag themselves (see lib/cycle/backtest.ts). Idempotent: re-running overwrites with revised values
 * (NDC revises history every month).
 *
 * Usage: tsx scripts/fetch-cycle.ts
 */
import { strFromU8, unzipSync } from 'fflate'
import { FRED_CSV_URL, INDICATORS, NDC_DATASET_URL, seriesName } from '../lib/cycle/config'
import { parseFredCsv, toMonthly } from '../lib/cycle/fred'
import { extractNdcSeries } from '../lib/cycle/ndc'
import type { MonthPoint } from '../lib/cycle/types'
import { upsertSeries } from '../lib/macro-store'

const REQUEST_TIMEOUT_MS = 30_000
const MAX_ZIP_BYTES = 10 * 1024 * 1024
const FRED_START = '2000-01-01'
const NDC_HOST_SUFFIX = '.ndc.gov.tw'

const toStored = (points: readonly MonthPoint[]) => points.map(p => ({ date: `${p.month}-01`, value: p.value }))

async function fetchOk(url: string): Promise<Response> {
  const res = await fetch(url, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) })
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${new URL(url).host}`)
  return res
}

async function resolveNdcZipUrl(): Promise<string> {
  const body = (await (await fetchOk(NDC_DATASET_URL)).json()) as {
    result?: { distribution?: Array<{ resourceDownloadUrl?: string }> }
  }
  const url = body.result?.distribution?.[0]?.resourceDownloadUrl
  if (!url) throw new Error('data.gov.tw dataset 6099 has no download URL')
  const parsed = new URL(url)
  if (parsed.protocol !== 'https:' || !parsed.hostname.endsWith(NDC_HOST_SUFFIX)) {
    throw new Error(`Refusing to download from unexpected host: ${parsed.hostname}`)
  }
  return url
}

async function syncNdc(): Promise<number> {
  const res = await fetchOk(await resolveNdcZipUrl())
  const bytes = new Uint8Array(await res.arrayBuffer())
  if (bytes.length > MAX_ZIP_BYTES) throw new Error(`NDC bundle too large: ${bytes.length} bytes`)
  const files = Object.fromEntries(Object.entries(unzipSync(bytes)).map(([name, data]) => [name, strFromU8(data)]))
  const { series, missing } = extractNdcSeries(files)
  for (const [id, points] of series) upsertSeries(seriesName(id), toStored(points))
  if (missing.length > 0) process.stderr.write(`[cycle] NDC columns not found: ${missing.join(', ')}\n`)
  process.stdout.write(`[cycle] NDC: ${series.size} series\n`)
  return missing.length
}

async function syncFred(): Promise<number> {
  let failures = 0
  for (const def of INDICATORS) {
    if (def.source.kind !== 'fred') continue
    const { id: fredId, aggregate } = def.source
    try {
      const res = await fetchOk(`${FRED_CSV_URL}?id=${encodeURIComponent(fredId)}&cosd=${FRED_START}`)
      const points = toMonthly(parseFredCsv(await res.text(), fredId), aggregate)
      if (points.length === 0) throw new Error('no observations')
      upsertSeries(seriesName(def.id), toStored(points))
      process.stdout.write(`[cycle] FRED ${fredId}: ${points.length} months (latest ${points.at(-1)?.month})\n`)
    } catch (err) {
      failures++
      process.stderr.write(`[cycle] FRED ${fredId} failed: ${(err as Error).message}\n`)
    }
  }
  return failures
}

async function main(): Promise<void> {
  const ndcProblems = await syncNdc().catch((err: Error) => {
    process.stderr.write(`[cycle] NDC failed: ${err.message}\n`)
    return 1
  })
  const fredProblems = await syncFred()
  if (ndcProblems + fredProblems > 0) process.exitCode = 1
  process.stdout.write('[cycle] done\n')
}

main().catch(err => {
  process.stderr.write(`[cycle] failed: ${(err as Error).message}\n`)
  process.exit(1)
})
