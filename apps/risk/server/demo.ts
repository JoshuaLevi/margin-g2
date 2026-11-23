// DEMO mode (?demo=1): two made-up positions so the whole flow runs in the simulator without
// keys. The BTC long drifts towards its liquidation price and crosses the 2 % alert after about
// 20 s; the ETH short stays calm and is read-only, like Hyperliquid. Orders never leave the
// server: they change the made-up position in the store. Everything is labelled DEMO.
import type { Store } from '@headsup/server/store'
import { distanceTo } from '../shared/risk'
import { formatQty } from '../shared/format'
import type { ExecResult } from '../shared/types'
import type { PlanAction, Venue, VenuePosition, VenueSnapshot } from './venues'

export interface DemoState {
  readonly startedAt: number
  readonly btcSize: number
  readonly btcStop: number | null
  readonly btcTarget: number | null
}

const BTC = { entry: 62_000, liq: 59_100, leverage: 20, start: 61_850, floor: 60_150, size: 0.15 }
const ETH = { entry: 3_000, liq: 3_280, leverage: 10, size: 4 }
/** Seconds the BTC price takes to slide from the start to the alert zone. */
export const DRIFT_S = 25
const CANDLE_S = 10
const CANDLES = 30

const smooth = (x: number): number => x * x * (3 - 2 * x)

// Slow waves only: the 10 s demo candles would turn fast wiggles into a zigzag.
/** The made-up BTC mark, t seconds into the session. */
export function demoBtcPrice(t: number): number {
  // Before the session the price was sliding gently from higher up.
  const before = t < 0 ? -t * 2.5 : 0
  const slide = BTC.start - (BTC.start - BTC.floor) * smooth(Math.min(1, Math.max(0, t / DRIFT_S)))
  const settle = t > DRIFT_S ? 230 * Math.sin((t - DRIFT_S) / 6) : 0
  return before + slide + settle + 25 * Math.sin(t / 3.5)
}

export function demoEthPrice(t: number): number {
  return 2_960 + 18 * Math.sin(t / 14) + 5 * Math.sin(t / 5)
}

function candles(price: (t: number) => number, t: number, prefix: string): { key: string; closes: number[] } {
  const last = Math.floor(t / CANDLE_S)
  const closes = Array.from({ length: CANDLES }, (_, i) => price((last - CANDLES + 1 + i) * CANDLE_S))
  return { key: `spark-demo-${prefix}-${last}`, closes }
}

const KEY = (deviceId: string) => `demo:${deviceId}`

export async function resetDemo(store: Store, deviceId: string, now: number): Promise<DemoState> {
  const state: DemoState = { startedAt: now, btcSize: BTC.size, btcStop: null, btcTarget: null }
  await store.set(KEY(deviceId), state)
  return state
}

async function load(store: Store, deviceId: string, now: number): Promise<DemoState> {
  return (await store.get<DemoState>(KEY(deviceId))) ?? resetDemo(store, deviceId, now)
}

function btcPosition(state: DemoState, now: number): VenuePosition {
  const t = (now - state.startedAt) / 1000
  const mark = demoBtcPrice(t)
  const margin = (BTC.entry * state.btcSize) / BTC.leverage
  const pnl = (mark - BTC.entry) * state.btcSize
  const protective = [
    ...(state.btcStop ? [{ orderId: 1, kind: 'stop' as const, stopPrice: state.btcStop, quantity: state.btcSize }] : []),
    ...(state.btcTarget ? [{ orderId: 2, kind: 'takeProfit' as const, stopPrice: state.btcTarget, quantity: state.btcSize }] : []),
  ]
  return {
    id: 'demo:BTC',
    venue: 'demo',
    venueLabel: 'Binance DEMO',
    badge: 'DEMO',
    writable: true,
    symbol: 'BTC',
    quote: 'USDT',
    side: 'long',
    size: state.btcSize,
    sizeText: formatQty(state.btcSize),
    entryPrice: BTC.entry,
    markPrice: mark,
    pnl,
    pnlPct: margin > 0 ? pnl / margin : null,
    leverage: BTC.leverage,
    marginMode: 'isolated',
    marginUsed: margin,
    risk: { kind: 'liq', price: BTC.liq, distance: distanceTo('long', mark, BTC.liq) },
    stopPrice: state.btcStop,
    takeProfitPrice: state.btcTarget,
    spark: candles(demoBtcPrice, t, 'btc'),
    // Like the futures testnet: one-way mode, conditional orders lock nothing.
    trading: { pair: 'BTCUSDT', step: '0.001', minQty: 0.001, minNotional: 0, tick: '0.1', free: state.btcSize, protective, locksUnits: false, positionSide: 'BOTH' },
  }
}

function ethPosition(state: DemoState, now: number): VenuePosition {
  const t = (now - state.startedAt) / 1000
  const mark = demoEthPrice(t)
  const margin = (ETH.entry * ETH.size) / ETH.leverage
  const pnl = (ETH.entry - mark) * ETH.size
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
    risk: { kind: 'liq', price: ETH.liq, distance: distanceTo('short', mark, ETH.liq) },
    stopPrice: null,
    takeProfitPrice: null,
    spark: candles(demoEthPrice, t, 'eth'),
    trading: null,
  }
}

export function createDemoVenue(store: Store, deviceId: string, now: () => number): Venue {
  async function snapshot(): Promise<VenueSnapshot> {
    const state = await load(store, deviceId, now())
    const positions = [...(state.btcSize > 0 ? [btcPosition(state, now())] : []), ethPosition(state, now())]
    return { positions, status: { venue: 'demo', label: 'DEMO', configured: true, ok: true, message: 'Made-up positions, nothing is real' } }
  }

  async function execute(action: PlanAction): Promise<ExecResult> {
    const state = await load(store, deviceId, now())
    if (action.pair !== 'BTCUSDT' || action.side !== 'SELL') throw new Error('Refused: the DEMO venue only reduces the BTC long')
    const qty = Number(action.quantity)
    if (action.kind === 'market') {
      const price = demoBtcPrice((now() - state.startedAt) / 1000)
      const left = Math.max(0, Math.round((state.btcSize - qty) * 1000) / 1000)
      await store.set(KEY(deviceId), { ...state, btcSize: left, ...(left === 0 ? { btcStop: null, btcTarget: null } : {}) })
      return { kind: 'filled', side: 'SELL', quantity: action.quantity, symbol: 'BTC', avgPrice: Math.round(price * 10) / 10, notional: qty * price, quote: 'USDT', venueLabel: 'Binance DEMO', protection: [] }
    }
    const stopPrice = Number(action.stopPrice)
    // Like futures: a new stop replaces the stop, a new take profit replaces the take profit.
    await store.set(KEY(deviceId), action.kind === 'stop' ? { ...state, btcStop: stopPrice } : { ...state, btcTarget: stopPrice })
    return { kind: 'set', what: action.kind, stopPrice, quantity: action.quantity, symbol: 'BTC', venueLabel: 'Binance DEMO' }
  }

  return { id: 'demo', label: 'DEMO', writable: true, snapshot, execute }
}
