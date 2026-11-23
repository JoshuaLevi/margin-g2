// Hyperliquid, read-only: the public info endpoint with an address, no key, no signing.
// Docs: https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint
//   POST https://api.hyperliquid.xyz/info {"type":"clearinghouseState","user":"0x..."}
//   POST https://api.hyperliquid.xyz/info {"type":"candleSnapshot","req":{coin,interval,startTime,endTime}}
// Mainnet info is public and safe to read. Margin never calls /exchange: there is no code for it,
// and info() refuses any request type outside the read-only list below.
import { riskLine } from '../shared/risk'
import { formatQty, shortAddress } from '../shared/format'
import type { HttpFetch } from './binance/client'
import type { CandleSeries } from '../shared/types'
import { CHART_CANDLES, CHART_INTERVAL } from './binance/numbers'
import type { Venue, VenuePosition, VenueSnapshot } from './venues'

export const HL_INFO_URL = 'https://api.hyperliquid.xyz/info'
const READ_ONLY_TYPES = new Set(['clearinghouseState', 'candleSnapshot'])
const MAX_POSITIONS = 8
const CANDLES_TTL_MS = 15_000

export function isAddress(value: string | null | undefined): value is string {
  return typeof value === 'string' && /^0x[0-9a-fA-F]{40}$/.test(value.trim())
}

export class HyperliquidError extends Error {}

type RawPosition = {
  coin?: string
  szi?: string
  entryPx?: string | null
  positionValue?: string
  unrealizedPnl?: string
  returnOnEquity?: string
  liquidationPx?: string | null
  marginUsed?: string
  leverage?: { type?: string; value?: number }
}

export interface ClearinghouseSummary {
  readonly accountValue: number
  readonly marginUsed: number
  readonly positions: ReadonlyArray<Omit<VenuePosition, 'chart'>>
}

/** clearinghouseState -> positions, closest to liquidation first. */
export function parseClearinghouse(json: unknown): ClearinghouseSummary {
  const state = json as { marginSummary?: { accountValue?: string; totalMarginUsed?: string }; assetPositions?: Array<{ position?: RawPosition }> } | null
  if (!state || typeof state !== 'object' || !Array.isArray(state.assetPositions)) throw new HyperliquidError('Hyperliquid answered in an unexpected shape')
  const positions = state.assetPositions
    .map((a) => a.position)
    .filter((p): p is RawPosition => !!p && typeof p.coin === 'string' && Number(p.szi) !== 0 && !p.coin.includes(':'))
    .map((p) => {
      const szi = Number(p.szi)
      const size = Math.abs(szi)
      const side = szi > 0 ? ('long' as const) : ('short' as const)
      const mark = Number(p.positionValue) / size
      const liq = p.liquidationPx === null || p.liquidationPx === undefined ? null : Number(p.liquidationPx)
      const roe = Number(p.returnOnEquity)
      return {
        id: `hyperliquid:${p.coin}`,
        venue: 'hyperliquid' as const,
        venueLabel: 'Hyperliquid',
        badge: 'READ-ONLY',
        writable: false,
        symbol: p.coin!,
        quote: 'USD',
        side,
        size,
        sizeText: formatQty(String(p.szi).replace('-', '')),
        entryPrice: p.entryPx ? Number(p.entryPx) : null,
        markPrice: mark,
        pnl: Number(p.unrealizedPnl),
        pnlPct: Number.isFinite(roe) ? roe : null,
        leverage: p.leverage?.value ?? null,
        marginMode: p.leverage?.type === 'isolated' ? ('isolated' as const) : ('cross' as const),
        marginUsed: p.marginUsed ? Number(p.marginUsed) : null,
        risk: riskLine('liq', side, mark, liq, size),
        // Read-only: Margin does not read Hyperliquid orders.
        stopPrice: null,
        takeProfitPrice: null,
        trading: null,
      }
    })
    .sort((a, b) => (a.risk.distance ?? Infinity) - (b.risk.distance ?? Infinity))
    .slice(0, MAX_POSITIONS)
  return { accountValue: Number(state.marginSummary?.accountValue ?? 0), marginUsed: Number(state.marginSummary?.totalMarginUsed ?? 0), positions }
}

type Candle = { t?: number; T?: number; o?: string; h?: string; l?: string; c?: string }

/** candleSnapshot -> the closed candles; the key is the newest one's open time. */
export function candlesFromSnapshot(candles: readonly Candle[], now: number, coin: string): CandleSeries | null {
  const done = candles.filter((c) => typeof c.T === 'number' && c.T < now && [c.o, c.h, c.l, c.c].every((v) => Number(v) > 0))
  if (done.length < 2) return null
  return { key: `candles-hl-${coin}-${done[done.length - 1]!.t}`, candles: done.slice(-CHART_CANDLES).map((c) => ({ open: Number(c.o), high: Number(c.h), low: Number(c.l), close: Number(c.c) })) }
}

export interface HyperliquidOptions {
  readonly address: string
  readonly fetch: HttpFetch
  readonly now?: () => number
  readonly timeoutMs?: number
}

/** The only way Margin talks to Hyperliquid. */
export async function info<T>(http: HttpFetch, body: { type: string } & Record<string, unknown>, timeoutMs = 8000): Promise<T> {
  if (!READ_ONLY_TYPES.has(body.type)) throw new HyperliquidError(`Refused: "${body.type}" is not a read-only Hyperliquid request`)
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await http(HL_INFO_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: controller.signal })
    if (response.status === 429) throw new HyperliquidError('Hyperliquid rate limit, slowing down')
    if (!response.ok) throw new HyperliquidError(`Hyperliquid answered ${response.status}`)
    return (await response.json()) as T
  } catch (error: unknown) {
    if (error instanceof HyperliquidError) throw error
    throw new HyperliquidError((error as { name?: string })?.name === 'AbortError' ? 'Hyperliquid did not answer' : 'Hyperliquid could not be reached')
  } finally {
    clearTimeout(timer)
  }
}

const candleCache = new Map<string, { at: number; value: Candle[] }>()

export function createHyperliquidVenue(options: HyperliquidOptions): Venue {
  const now = options.now ?? Date.now
  const address = options.address.trim()
  const label = `Hyperliquid ${shortAddress(address)}`

  async function candles(coin: string): Promise<Candle[]> {
    const hit = candleCache.get(coin)
    if (hit && now() - hit.at < CANDLES_TTL_MS) return hit.value
    const end = now()
    const value = await info<Candle[]>(options.fetch, { type: 'candleSnapshot', req: { coin, interval: CHART_INTERVAL, startTime: end - (CHART_CANDLES + 2) * 5 * 60_000, endTime: end } }, options.timeoutMs)
    candleCache.set(coin, { at: now(), value: Array.isArray(value) ? value : [] })
    return candleCache.get(coin)!.value
  }

  async function snapshot(): Promise<VenueSnapshot> {
    try {
      const state = parseClearinghouse(await info(options.fetch, { type: 'clearinghouseState', user: address }, options.timeoutMs))
      const positions = await Promise.all(
        state.positions.map(async (p) => ({ ...p, chart: candlesFromSnapshot(await candles(p.symbol).catch(() => []), now(), p.symbol) })),
      )
      return { positions, status: { venue: 'hyperliquid', label, configured: true, ok: true, message: positions.length === 0 ? 'No open positions' : null } }
    } catch (error: unknown) {
      return { positions: [], status: { venue: 'hyperliquid', label, configured: true, ok: false, message: error instanceof Error ? error.message : 'Hyperliquid failed' } }
    }
  }

  return { id: 'hyperliquid', label, writable: false, snapshot }
}
