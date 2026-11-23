// npm run smoke:binance: one signed, read-only call to the Binance TESTNET to prove the key works.
// Spot (default): GET /api/v3/account. Futures (BINANCE_MARKET=futures): GET /fapi/v3/account on
// the configured host; when that host refuses the key, it tries the other futures testnet host and
// says which one to set. Prints balances and open positions, never the key.
import { existsSync } from 'node:fs'
import { binanceMarket, parseSymbols } from '../server/app'
import { BinanceError, createBinanceClient, type BinanceKeys } from '../server/binance/client'
import { FUTURES_TESTNET_REST, futuresHost, SPOT_TESTNET_REST, type FuturesHost } from '../server/binance/guard'

if (existsSync('.env')) process.loadEnvFile('.env')
const apiKey = process.env.BINANCE_TESTNET_API_KEY?.trim()
const apiSecret = process.env.BINANCE_TESTNET_API_SECRET?.trim()

type FuturesAccount = { totalWalletBalance?: string; availableBalance?: string; totalUnrealizedProfit?: string; positions?: Array<{ symbol: string; positionAmt: string; unrealizedProfit: string }> }

async function futures(keys: BinanceKeys): Promise<void> {
  const configured = futuresHost(process.env.BINANCE_FUTURES_HOST)
  const order: FuturesHost[] = configured === 'demo' ? ['demo', 'testnet'] : ['testnet', 'demo']
  let firstError: unknown = null
  for (const host of order) {
    const client = createBinanceClient({ keys, base: FUTURES_TESTNET_REST[host], timePath: '/fapi/v1/time' })
    try {
      const account = await client.signed<FuturesAccount>('GET', '/fapi/v3/account')
      const open = (account.positions ?? []).filter((p) => Number(p.positionAmt) !== 0)
      console.log(`ok   signed call to ${FUTURES_TESTNET_REST[host]} (USD-M futures testnet): wallet ${account.totalWalletBalance} USDT, available ${account.availableBalance}, ${open.length} open positions`)
      for (const p of open) console.log(`     ${p.symbol} ${p.positionAmt} · unrealized ${p.unrealizedProfit}`)
      if (host !== configured) console.log(`note your key works on "${host}", not on "${configured}": set BINANCE_FUTURES_HOST=${host} in .env`)
      return
    } catch (error: unknown) {
      firstError ??= error
      const keyProblem = error instanceof BinanceError && error.code !== null && [-2008, -2014, -2015].includes(error.code)
      if (!keyProblem) throw error
    }
  }
  throw firstError
}

async function spot(keys: BinanceKeys): Promise<void> {
  const client = createBinanceClient({ keys, base: SPOT_TESTNET_REST, timePath: '/api/v3/time' })
  const account = await client.signed<{ canTrade?: boolean; balances?: Array<{ asset: string; free: string; locked: string }> }>('GET', '/api/v3/account', { omitZeroBalances: true })
  const balances = account.balances ?? []
  console.log(`ok   signed call to ${SPOT_TESTNET_REST} (spot testnet): canTrade=${account.canTrade}, ${balances.length} assets with a balance`)
  for (const symbol of parseSymbols(process.env.BINANCE_SYMBOLS)) {
    const base = symbol.replace(/(USDT|USDC|FDUSD|BUSD)$/, '')
    const b = balances.find((x) => x.asset === base)
    console.log(`     ${symbol}: ${b ? `${b.free} free, ${b.locked} locked` : 'nothing held'}`)
  }
}

async function main(): Promise<void> {
  if (!apiKey || !apiSecret) throw new Error('BINANCE_TESTNET_API_KEY and BINANCE_TESTNET_API_SECRET are not set (SETUP.md, step 1)')
  const market = binanceMarket(process.env.BINANCE_MARKET)
  await (market === 'spot' ? spot : futures)({ apiKey, apiSecret })
}

main().catch((error: unknown) => {
  console.error(`FAIL ${error instanceof Error ? error.message : String(error)}`)
  process.exitCode = 1
})
