// DEMO mode (?demo=1): the whole flow in the simulator without keys, clearly labelled DEMO.
// BTC and ETH run the real spot path: the same spot venue, planner and session P&L as the live
// spot testnet, against the in-memory testnet in demo-exchange.ts. BTC's stop comes within the 2 %
// alert after about 20 s; ETH has no stop and no buy price. Orders never leave the server.
// Only with ENABLE_HYPERLIQUID on, a made-up read-only short stands in for a Hyperliquid position.
import type { Store } from '@headsup/server/store'
import { formatQty } from '../shared/format'
import { riskLine } from '../shared/risk'
import { createBinanceClient } from './binance/client'
import { SPOT_TESTNET_REST } from './binance/guard'
import { createSpotVenue } from './binance/spot'
import { createDemoExchange, DEMO_PAIRS, resetDemoExchange } from './demo-exchange'
import type { Venue, VenuePosition, VenueSnapshot } from './venues'

export { demoBtcPrice, demoEthPrice, DRIFT_S } from './demo-exchange'

const ETH = { entry: 3_000, liq: 3_280, leverage: 10, size: 4 }
const CANDLE_S = 10
const CANDLES = 20
/** The in-memory testnet checks no signature; these only satisfy the client's shape. */
const DEMO_KEYS = { apiKey: 'demo-not-a-key', apiSecret: 'demo-not-a-secret' }

/** The made-up read-only short (ENABLE_HYPERLIQUID only). */
export function demoHlEthPrice(t: number): number {
  return 2_960 + 18 * Math.sin(t / 14) + 5 * Math.sin(t / 5)
}

export async function resetDemo(store: Store, deviceId: string, now: number): Promise<void> {
  await resetDemoExchange(store, deviceId, now)
}

function hlStandIn(startedAt: number, now: number): VenuePosition {
  const t = (now - startedAt) / 1000
  const mark = demoHlEthPrice(t)
  const margin = (ETH.entry * ETH.size) / ETH.leverage
  const pnl = (ETH.entry - mark) * ETH.size
  const last = Math.floor(t / CANDLE_S)
  return {
    id: 'demo:ETH',
    venue: 'demo',
    venueLabel: 'Hyperliquid DEMO',
    badge: 'DEMO READ-ONLY',
    writable: false,
    symbol: 'ETH',
    quote: 'USD',
    side: 'short',
    size: ETH.size,
    sizeText: formatQty(ETH.size),
    entryPrice: ETH.entry,
    markPrice: mark,
    pnl,
    pnlPct: pnl / margin,
    leverage: ETH.leverage,
    marginMode: 'cross',
    marginUsed: margin,
    risk: riskLine('liq', 'short', mark, ETH.liq, ETH.size),
    stopPrice: null,
    takeProfitPrice: null,
    chart: {
      key: `candles-demo-hl-eth-${last}`,
      candles: Array.from({ length: CANDLES }, (_, i) => {
        const n = last - CANDLES + 1 + i
        const prices = Array.from({ length: CANDLE_S + 1 }, (_, k) => demoHlEthPrice(n * CANDLE_S + k))
        return { open: prices[0]!, high: Math.max(...prices), low: Math.min(...prices), close: prices[prices.length - 1]! }
      }),
    },
    trading: null,
  }
}

export function createDemoVenue(store: Store, deviceId: string, now: () => number, options: { readonly hyperliquid?: boolean } = {}): Venue {
  const exchange = createDemoExchange(store, deviceId, now)
  const client = createBinanceClient({ keys: DEMO_KEYS, base: SPOT_TESTNET_REST, timePath: '/api/v3/time', fetch: exchange.fetch, now })
  const spot = createSpotVenue({ client, symbols: Object.keys(DEMO_PAIRS), now, as: { id: 'demo', label: 'Binance spot DEMO', badge: 'DEMO' } })

  async function snapshot(): Promise<VenueSnapshot> {
    const held = await spot.snapshot()
    const state = await store.get<{ startedAt?: number }>(`demo:${deviceId}`)
    const positions = [...held.positions, ...(options.hyperliquid ? [hlStandIn(state?.startedAt ?? now(), now())] : [])]
    const failed = held.status.ok ? null : held.status.message
    return { positions, status: { venue: 'demo', label: 'DEMO', configured: true, ok: held.status.ok, message: failed ?? 'Made-up positions, nothing is real' } }
  }

  return { id: 'demo', label: 'DEMO', writable: true, snapshot, execute: spot.execute }
}
