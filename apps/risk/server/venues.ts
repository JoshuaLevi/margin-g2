// What every venue gives the server: a snapshot of positions with their status, and for the
// writable ones (Binance futures or spot testnet, DEMO) a way to execute a confirmed,
// reduce-only plan.
import type { ExecResult, PositionView, SourceStatus, VenueId } from '../shared/types'

export interface ProtectiveOrder {
  readonly orderId: number
  readonly kind: 'stop' | 'takeProfit'
  readonly stopPrice: number
  readonly quantity: number
}

/** Order rules and balances the planner needs; only writable venues have them. */
export interface TradingInfo {
  /** Exchange symbol, for example "BTCUSDT". */
  readonly pair: string
  /** LOT_SIZE stepSize as the exchange writes it ("0.00001000"). */
  readonly step: string
  readonly minQty: number
  readonly minNotional: number
  /** PRICE_FILTER tickSize ("0.01000000"). */
  readonly tick: string
  /** Units not locked in open orders. */
  readonly free: number
  readonly protective: readonly ProtectiveOrder[]
  /**
   * Spot: an open stop or take profit locks the coins it would sell, so selling more than the
   * free amount means cancelling it first. Futures: conditional orders lock nothing.
   */
  readonly locksUnits: boolean
  /** Futures: "BOTH" in one-way mode, "LONG" or "SHORT" in hedge mode. Spot: null. */
  readonly positionSide: 'BOTH' | 'LONG' | 'SHORT' | null
}

/** One of your own fills (spot myTrades), for P&L since the session started. Server-only. */
export interface Fill {
  readonly time: number
  readonly side: 'buy' | 'sell'
  readonly qty: number
  readonly price: number
  /** Fee paid in the quote asset (USDT), and in the base asset (it shrinks the holding). Fees in BNB are not counted. */
  readonly quoteFee: number
  readonly baseFee: number
}

export interface VenuePosition extends Omit<PositionView, 'pnl' | 'pnlPct' | 'pnlBasis' | 'entryPnl' | 'entryPnlPct'> {
  /** Against the entry, only for venues that know it (futures, Hyperliquid, spot when your fills explain the holding). */
  readonly pnl: number | null
  readonly pnlPct: number | null
  readonly trading: TradingInfo | null
  /** Spot: your recent fills of this pair, newest last. Never sent to the glasses. */
  readonly fills?: readonly Fill[]
}

export interface VenueSnapshot {
  readonly positions: readonly VenuePosition[]
  readonly status: SourceStatus
}

/** A stop or take profit as the exchange wants it: price on the tick, quantity on the step. */
export interface ProtectiveLeg {
  readonly kind: 'stop' | 'takeProfit'
  readonly stopPrice: string
  readonly quantity: string
}

/** An open protective order the plan cancels first; kept whole so a failed order can put it back. */
export interface CancelledOrder extends ProtectiveLeg {
  readonly orderId: number
}

/** A confirmed order, already rounded to the exchange's step and tick. Always reduce-only. */
export interface PlanAction {
  readonly kind: 'market' | 'stop' | 'takeProfit'
  readonly pair: string
  readonly symbol: string
  readonly quote: string
  /** Opposite of the position side, so the order can only shrink it. */
  readonly side: 'BUY' | 'SELL'
  readonly quantity: string
  readonly stopPrice: string | null
  /** Protective orders to cancel first: locked units (spot), a replaced stop, or a full close. */
  readonly cancel: readonly CancelledOrder[]
  /**
   * Protective orders to place after a partial close, so what stays open stays covered. Spot only:
   * there a stop locks the coins it would sell, so close half must lift it and set it again for
   * the rest. A futures stop is closePosition and covers whatever is left by itself.
   */
  readonly restore: readonly ProtectiveLeg[]
  readonly positionSide: 'BOTH' | 'LONG' | 'SHORT' | null
  readonly reduceOnly: true
  /** newClientOrderId of the main order, from the plan id: when Binance's answer is lost, Margin asks for the order by it. */
  readonly clientOrderId: string
}

export interface Venue {
  readonly id: VenueId
  readonly label: string
  readonly writable: boolean
  snapshot(): Promise<VenueSnapshot>
  execute?(action: PlanAction): Promise<ExecResult>
}

/** Strips server-only fields before positions go to the glasses. */
export function toView(p: VenuePosition, pnl: { pnl: number | null; pnlPct: number | null; pnlBasis: PositionView['pnlBasis'] }): PositionView {
  const { trading: _trading, fills: _fills, ...rest } = p
  return { ...rest, ...pnl, entryPnl: p.pnl, entryPnlPct: p.pnlPct }
}
