import type { NextRequest } from 'next/server'
import { recordTrade } from '@/lib/portfolio-store'
import { guarded, ok, readJson } from '@/lib/portfolio-api'
import { refreshHoldingQuotes } from '@/scripts/prices/holding-quotes'

export const dynamic = 'force-dynamic'

/**
 * Record a buy or sell: updates the holding, the cash budget and the trade log in one step.
 * A ticker the app does not track gets its price fetched right away (see holdings route).
 */
export async function POST(request: NextRequest) {
  return guarded(request, async () => {
    const position = recordTrade(await readJson(request))
    const { missing } = await refreshHoldingQuotes([position.ticker])
    return ok({ ...position, missingQuotes: missing }, 201)
  })
}
