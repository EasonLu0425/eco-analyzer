import type { NextRequest } from 'next/server'
import { removeHolding, setHolding, setHoldings } from '@/lib/portfolio-store'
import { guarded, ok, readJson } from '@/lib/portfolio-api'
import { MAX_BATCH_HOLDINGS, parseTicker } from '@/lib/portfolio'
import { refreshHoldingQuotes } from '@/scripts/prices/holding-quotes'

export const dynamic = 'force-dynamic'

/** Room for MAX_BATCH_HOLDINGS rows of about 60 JSON characters each. */
const MAX_BATCH_BODY_CHARS = MAX_BATCH_HOLDINGS * 100

/**
 * Overwrite holdings with what the user typed in (shares + average cost). Cash is unchanged.
 * Body is one holding or an array of them (saved all or nothing). Prices for saved tickers that the
 * app does not already track are fetched right away; `missingQuotes` lists those Yahoo had no data for.
 */
export async function PUT(request: NextRequest) {
  return guarded(request, async () => {
    const body = await readJson(request, MAX_BATCH_BODY_CHARS)
    const holdings = Array.isArray(body) ? setHoldings(body) : [setHolding(body)]
    const { missing } = await refreshHoldingQuotes(holdings.map(h => h.ticker))
    return ok({ holdings, missingQuotes: missing })
  })
}

export async function DELETE(request: NextRequest) {
  return guarded(request, () => {
    const ticker = parseTicker(request.nextUrl.searchParams.get('ticker'))
    removeHolding(ticker)
    return ok({ ticker })
  })
}
