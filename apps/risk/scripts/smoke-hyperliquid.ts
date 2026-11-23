// npm run smoke:hyperliquid [address]: one read-only call to the public Hyperliquid info API
// (clearinghouseState) for HYPERLIQUID_ADDRESS or the address given. No key exists or is needed.
import { existsSync } from 'node:fs'
import { formatPct, formatPrice } from '../shared/format'
import { defaultFetch } from '../server/binance/client'
import { HL_INFO_URL, info, isAddress, parseClearinghouse } from '../server/hyperliquid'

if (existsSync('.env')) process.loadEnvFile('.env')
const address = (process.argv[2] ?? process.env.HYPERLIQUID_ADDRESS ?? '').trim()

async function main(): Promise<void> {
  if (!isAddress(address)) throw new Error('give an address: npm run smoke:hyperliquid 0x... or set HYPERLIQUID_ADDRESS (SETUP.md, step 3)')
  const state = parseClearinghouse(await info(defaultFetch, { type: 'clearinghouseState', user: address }))
  console.log(`ok   ${HL_INFO_URL} answered: account value ${state.accountValue.toFixed(2)} USD, margin used ${state.marginUsed.toFixed(2)}, ${state.positions.length} open positions`)
  for (const p of state.positions) console.log(`     ${p.symbol} ${p.side} ${p.sizeText} · mark ${formatPrice(p.markPrice)} · liq ${p.risk.price === null ? 'none' : `${formatPrice(p.risk.price)} (${formatPct(p.risk.distance ?? 0)} away)`}`)
}

main().catch((error: unknown) => {
  console.error(`FAIL ${error instanceof Error ? error.message : String(error)}`)
  process.exitCode = 1
})
