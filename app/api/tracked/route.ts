import type { NextRequest } from 'next/server'
import { guarded, ok, readJson } from '@/lib/portfolio-api'
import { InputError } from '@/lib/portfolio'
import { taipeiToday } from '@/lib/report-store'
import { parseTrackedAction, runTrackedAction } from '@/lib/tracked-actions'
import { TrackedItemError } from '@/lib/tracked-items'

export const dynamic = 'force-dynamic'

/**
 * Pin, unpin, drop or reopen one tracked item from the dashboard. Body: `{ id, action }`.
 * Behind the same loopback-Host and same-origin guard as the portfolio writes; the date and the
 * recorded reason are fixed server-side, never taken from the request.
 */
export async function PATCH(request: NextRequest) {
  return guarded(request, async () => {
    try {
      const action = parseTrackedAction(await readJson(request))
      runTrackedAction(action, taipeiToday())
      return ok(action)
    } catch (err: unknown) {
      if (err instanceof TrackedItemError) throw new InputError(err.message)
      throw err
    }
  })
}
