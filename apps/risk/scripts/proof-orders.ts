// npm run proof:orders: Binance's own record of the orders, live, for a terminal beside the lens.
// Polls the signed, read-only GET /api/v3/allOrders on the spot testnet and prints each order as
// Binance returns it, limited to seven of Binance's own fields: orderId, side, type, origQty,
// executedQty, cummulativeQuoteQty and status. The first poll lists the latest orders; after that
// a new order gets "+" and an order whose status or filled quantity changed gets "~".
//
// Read-only: it never places, cancels or changes anything. It prints no key, no signature, no
// client order id and no time. Testnet only (server/binance/guard.ts).
// Usage: npm run proof:orders [-- --symbol ETHUSDT --limit 6 --every 1000 --once]
import { existsSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { createBinanceClient, type BinanceClient } from '../server/binance/client'
import { SPOT_TESTNET_REST } from '../server/binance/guard'

export const PROOF_FIELDS = ['orderId', 'side', 'type', 'origQty', 'executedQty', 'cummulativeQuoteQty', 'status'] as const
export type ProofField = (typeof PROOF_FIELDS)[number]
export type ProofRow = Readonly<Record<ProofField, string | number>>
export type Mark = ' ' | '+' | '~'

/** Only the seven fields, with Binance's own names and values; null for anything that is not an order. */
export function pick(raw: unknown): ProofRow | null {
  if (!raw || typeof raw !== 'object') return null
  const o = raw as Record<string, unknown>
  if (typeof o.orderId !== 'number') return null
  const row: Record<string, string | number> = {}
  for (const field of PROOF_FIELDS) {
    const value = o[field]
    row[field] = typeof value === 'string' || typeof value === 'number' ? value : ''
  }
  return row as ProofRow
}

/** What changed since the last poll. `seen` maps an order id to its status and filled quantity. */
export function diff(seen: ReadonlyMap<number, string>, rows: readonly ProofRow[], first: boolean): { lines: Array<{ mark: Mark; row: ProofRow }>; seen: Map<number, string> } {
  const next = new Map(seen)
  const lines: Array<{ mark: Mark; row: ProofRow }> = []
  for (const row of [...rows].sort((a, b) => Number(a.orderId) - Number(b.orderId))) {
    const id = Number(row.orderId)
    const state = `${row.status} ${row.executedQty}`
    const before = seen.get(id)
    next.set(id, state)
    if (first) lines.push({ mark: ' ', row })
    else if (before === undefined) lines.push({ mark: '+', row })
    else if (before !== state) lines.push({ mark: '~', row })
  }
  return { lines, seen: next }
}

export const formatLine = (mark: Mark, row: ProofRow): string => `${mark} ${JSON.stringify(row)}`

/** The request as a reader can check it, without the signed parts (timestamp, signature, key). */
export function requestLine(base: string, symbol: string, limit: number): string {
  return `GET ${base}/api/v3/allOrders?symbol=${symbol}&limit=${limit} (signed; key, timestamp and signature not shown)`
}

export interface ProofOptions {
  readonly client: BinanceClient
  readonly symbol: string
  readonly limit: number
  readonly everyMs: number
  /** One poll, then stop. */
  readonly once: boolean
  readonly write: (line: string) => void
  readonly sleep?: (ms: number) => Promise<void>
  /** Stops after this many polls (tests). */
  readonly polls?: number
}

export async function runProof(o: ProofOptions): Promise<void> {
  const sleep = o.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)))
  o.write(`Binance spot testnet, Binance's own order record`)
  o.write(requestLine(o.client.base, o.symbol, o.limit))
  o.write(`Fields as Binance names them: ${PROOF_FIELDS.join(' ')}`)
  let seen = new Map<number, string>()
  let first = true
  for (let poll = 0; o.polls === undefined || poll < o.polls; poll += 1) {
    if (!first) await sleep(o.everyMs)
    try {
      const answer = await o.client.signed<unknown[]>('GET', '/api/v3/allOrders', { symbol: o.symbol, limit: o.limit })
      const rows = (Array.isArray(answer) ? answer : []).map(pick).filter((r): r is ProofRow => r !== null)
      const result = diff(seen, rows, first)
      seen = result.seen
      for (const line of result.lines) o.write(formatLine(line.mark, line.row))
      if (first && rows.length === 0) o.write(`  no ${o.symbol} orders on this account yet`)
      first = false
    } catch (error: unknown) {
      // The client already removes the key from Binance's message.
      o.write(`! ${error instanceof Error ? error.message : String(error)}`)
      first = false
    }
    if (o.once) return
  }
}

function argument(name: string): string | undefined {
  const at = process.argv.indexOf(`--${name}`)
  return at >= 0 ? process.argv[at + 1] : undefined
}

async function main(): Promise<void> {
  if (existsSync('.env')) process.loadEnvFile('.env')
  const apiKey = process.env.BINANCE_TESTNET_API_KEY?.trim()
  const apiSecret = process.env.BINANCE_TESTNET_API_SECRET?.trim()
  if (!apiKey || !apiSecret) throw new Error('BINANCE_TESTNET_API_KEY and BINANCE_TESTNET_API_SECRET are not set (SETUP.md, step 1)')
  const symbol = (argument('symbol') ?? process.env.BINANCE_SYMBOLS?.split(',')[0] ?? 'ETHUSDT').trim().toUpperCase()
  if (!/^[A-Z0-9]{5,20}$/.test(symbol)) throw new Error(`not a symbol: ${symbol}`)
  const limit = Math.min(Math.max(Number(argument('limit') ?? 6) || 6, 1), 50)
  const everyMs = Math.max(Number(argument('every') ?? 1000) || 1000, 500)
  const client = createBinanceClient({ keys: { apiKey, apiSecret }, base: SPOT_TESTNET_REST, timePath: '/api/v3/time' })
  await runProof({ client, symbol, limit, everyMs, once: process.argv.includes('--once'), write: (line) => console.log(line) })
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error: unknown) => {
    console.error(`FAIL ${error instanceof Error ? error.message : String(error)}`)
    process.exitCode = 1
  })
}
