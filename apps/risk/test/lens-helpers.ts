// Builders for session states in lens and machine tests.
import type { PlanView, PositionView, PositionsResponse } from '../shared/types'
import { initialState, onData, type State } from '../src/session/machine'

export const T0 = 1_000_000

export function position(over: Partial<PositionView> = {}): PositionView {
  return {
    id: 'demo:BTC', venue: 'demo', venueLabel: 'Binance DEMO', badge: 'DEMO', writable: true, symbol: 'BTC', quote: 'USDT', side: 'long', size: 0.15, sizeText: '0.15',
    entryPrice: 62_000, markPrice: 61_000, pnl: -150, pnlPct: -0.3226, pnlBasis: 'entry', leverage: 20, marginMode: 'isolated', marginUsed: 465,
    risk: { kind: 'liq', price: 59_100, distance: 0.0311 }, stopPrice: null, takeProfitPrice: null, spark: { key: 'spark-demo-btc-1', closes: [61_500, 61_200, 61_000] },
    entryPnl: over.pnlBasis === 'session' ? null : (over.pnl ?? -150),
    entryPnlPct: over.pnlBasis === 'session' ? null : (over.pnlPct ?? -0.3226),
    ...over,
  }
}

export const hlShort = (over: Partial<PositionView> = {}): PositionView =>
  position({ id: 'hyperliquid:ETH', venue: 'hyperliquid', venueLabel: 'Hyperliquid 0x0000...00aa', badge: 'READ-ONLY', writable: false, symbol: 'ETH', quote: 'USD', side: 'short', size: 4, sizeText: '4', entryPrice: 3_000, markPrice: 2_960, pnl: 160, pnlPct: 0.133, leverage: 10, marginMode: 'cross', marginUsed: 1_200, risk: { kind: 'liq', price: 3_280, distance: 0.108 }, spark: null, ...over })

export const spotEth = (over: Partial<PositionView> = {}): PositionView =>
  position({ id: 'binance:ETHUSDT', venue: 'binance', venueLabel: 'Binance TESTNET', badge: 'TESTNET', symbol: 'ETH', size: 2, sizeText: '2', entryPrice: null, markPrice: 1_700, pnl: 12.4, pnlPct: 0.0036, pnlBasis: 'session', leverage: null, marginMode: 'spot', marginUsed: null, risk: { kind: 'none', price: null, distance: null }, spark: null, ...over })

export function response(positions: PositionView[], over: Partial<PositionsResponse> = {}): PositionsResponse {
  return {
    positions,
    sources: [...new Set(positions.map((p) => p.venue))].map((venue) => ({ venue, label: venue, configured: true, ok: true, message: null })),
    settings: { thresholdPct: 2, capUsd: 10_000, hlAddress: null, corner: 'pnl' },
    demo: false,
    serverTime: T0,
    ...over,
  }
}

export function withData(positions: PositionView[], over: Partial<PositionsResponse> = {}, demo = false, now = T0): State {
  return onData(initialState(demo, now), response(positions, over), now)[0]
}

export function planView(over: Partial<PlanView> = {}): PlanView {
  return { id: 'p1', positionId: 'demo:BTC', kind: 'close', venueLabel: 'Binance DEMO', badge: 'DEMO', question: 'Close 0.075 BTC long on DEMO?', detail: 'Market sell · reduce-only · ~4,575 USDT', note: '0.075 BTC stays open', capUsd: 10_000, quote: 'USDT', expiresAt: T0 + 20_000, ...over }
}
