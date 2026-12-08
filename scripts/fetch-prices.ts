import { updatePrices } from './prices/index'
import { refreshAllHoldingQuotes } from './prices/holding-quotes'

async function main() {
  console.log('[fetch-prices] Starting price update...')
  await updatePrices()
  await refreshAllHoldingQuotes()
  console.log('[fetch-prices] Done.')
}

main().catch(err => {
  console.error('[fetch-prices] Fatal error:', err)
  process.exit(1)
})
