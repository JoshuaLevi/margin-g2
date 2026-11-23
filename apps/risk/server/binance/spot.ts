// Binance spot testnet as a Margin venue: the main path (BINANCE_MARKET=spot, the default). Spot
// has no leverage and no liquidation, so a holding is a long position, the risk line is your own
// stop order, the entry is the average cost of your own fills, and the session counts P&L from
// when it first saw the position. Reduce-only on spot means: only SELL, never more than you hold.
// Endpoints (developers.binance.com, spot testnet):
//   GET  /api/v3/exchangeInfo   public, cached 1 h      LOT_SIZE, PRICE_FILTER, NOTIONAL
//   GET  /api/v3/ticker/price   public                  mark price
//   GET  /api/v3/klines         public, cached 15 s     candles for the chart (5 m)
//   GET  /api/v3/account        signed                  balances
//   GET  /api/v3/openOrders     signed                  your stop and take-profit orders
//   GET  /api/v3/myTrades       signed, cached 60 s     average entry price
//   POST /api/v3/order          signed                  MARKET, STOP_LOSS, TAKE_PROFIT (SELL only)
//   DELETE /api/v3/order        signed                  lift a protective order that holds the coins
// A stop locks the coins it would sell. Close half lifts it, sells, and sets it again on what is
// left; when the sale fails, every lifted order is set again before the error goes back.
import { distanceTo, movePct, NO_RISK_LINE } from '../../shared/risk'
import type { ExecResult, ProtectionResult } from '../../shared/types'
import { formatQty } from '../../shared/format'
import { BinanceError, UNKNOWN_ORDER, type BinanceClient } from './client'
import { candlesFromKlines, CHART_INTERVAL, CHART_LIMIT, putBackSentence, ttlCache } from './numbers'
import type { CancelledOrder, Fill, PlanAction, ProtectiveLeg, ProtectiveOrder, Venue, VenuePosition, VenueSnapshot } from '../venues'

export const LABEL = 'Binance spot TESTNET'
export const DEFAULT_SYMBOLS: readonly string[] = ['BTCUSDT', 'ETHUSDT']
const RULES_TTL_MS = 60 * 60_000
const KLINES_TTL_MS = 15_000
const TRADES_TTL_MS = 60_000

export interface SymbolRules {
  readonly symbol: string
  readonly base: string
  readonly quote: string
  readonly step: string
  readonly minQty: number
  readonly tick: string
  readonly minNotional: number
}

type Filter = { filterType?: string; stepSize?: string; minQty?: string; tickSize?: string; minNotional?: string }
type SymbolInfo = { symbol?: string; baseAsset?: string; quoteAsset?: string; filters?: Filter[] }

export function parseRules(info: unknown): Map<string, SymbolRules> {
  const out = new Map<string, SymbolRules>()
  const symbols = (info as { symbols?: SymbolInfo[] } | null)?.symbols ?? []
  for (const s of symbols) {
    if (!s.symbol || !s.baseAsset || !s.quoteAsset) continue
    const f = (type: string) => s.filters?.find((x) => x.filterType === type)
    const lot = f('LOT_SIZE')
    const price = f('PRICE_FILTER')
    const notional = f('NOTIONAL') ?? f('MIN_NOTIONAL')
    out.set(s.symbol, {
      symbol: s.symbol,
      base: s.baseAsset,
      quote: s.quoteAsset,
      step: lot?.stepSize ?? '0.00000001',
      minQty: Number(lot?.minQty ?? 0),
      tick: price?.tickSize ?? '0.01',
      minNotional: Number(notional?.minNotional ?? 0),
    })
  }
  return out
}

export interface Trade {
  readonly price: string
  readonly qty: string
  readonly commission: string
  readonly commissionAsset: string
  readonly isBuyer: boolean
  readonly time: number
}

/** Average cost of what is still held, or null when the trades do not explain the holding. */
export function averageEntry(trades: readonly Trade[], base: string, holding: number): number | null {
  let qty = 0
  let cost = 0
  for (const t of [...trades].sort((a, b) => a.time - b.time)) {
    const q = Number(t.qty)
    const p = Number(t.price)
    if (t.isBuyer) {
      const fee = t.commissionAsset === base ? Number(t.commission) : 0
      cost += q * p
      qty += q - fee
    } else if (qty > 0) {
      const avg = cost / qty
      const sold = Math.min(q, qty)
      qty -= sold
      cost -= avg * sold
    }
  }
  if (!(holding > 0) || !(qty > 0)) return null
  return Math.abs(qty - holding) / holding <= 0.01 ? cost / qty : null
}

/** A myTrades row as a fill; the fee counts only when it is paid in the pair's own assets. */
export function toFill(t: Trade, base: string, quote: string): Fill {
  const fee = Number(t.commission)
  return { time: t.time, side: t.isBuyer ? 'buy' : 'sell', qty: Number(t.qty), price: Number(t.price), quoteFee: t.commissionAsset === quote ? fee : 0, baseFee: t.commissionAsset === base ? fee : 0 }
}

/** The take profit closest to the price, the one that fires first. */
function lowestTarget(orders: readonly ProtectiveOrder[]): number | null {
  const targets = orders.filter((o) => o.kind === 'takeProfit' && o.stopPrice > 0).map((o) => o.stopPrice)
  return targets.length > 0 ? Math.min(...targets) : null
}

type RawOrder = { orderId?: number; side?: string; type?: string; stopPrice?: string; origQty?: string; executedQty?: string }

export function protectiveOrders(orders: readonly RawOrder[]): ProtectiveOrder[] {
  return orders
    .filter((o) => o.side === 'SELL' && typeof o.orderId === 'number' && /^(STOP_LOSS|STOP_LOSS_LIMIT|TAKE_PROFIT|TAKE_PROFIT_LIMIT)$/.test(o.type ?? ''))
    .map((o) => ({
      orderId: o.orderId!,
      kind: (o.type ?? '').startsWith('STOP') ? ('stop' as const) : ('takeProfit' as const),
      stopPrice: Number(o.stopPrice ?? 0),
      quantity: Number(o.origQty ?? 0) - Number(o.executedQty ?? 0),
    }))
}

export interface SpotVenueOptions {
  readonly client: BinanceClient
  readonly symbols?: readonly string[]
  readonly now?: () => number
  /** DEMO runs this same venue against its in-memory testnet, under its own id, label and badge. */
  readonly as?: { readonly id: 'binance' | 'demo'; readonly label: string; readonly badge: string }
}

export function createSpotVenue(options: SpotVenueOptions): Venue {
  const { client } = options
  const symbols = (options.symbols && options.symbols.length > 0 ? options.symbols : DEFAULT_SYMBOLS).map((s) => s.toUpperCase())
  const now = options.now ?? Date.now
  const venueId = options.as?.id ?? 'binance'
  const label = options.as?.label ?? LABEL
  const badge = options.as?.badge ?? 'TESTNET'
  const rulesCache = ttlCache<Map<string, SymbolRules>>(RULES_TTL_MS, now)
  const klinesCache = ttlCache<unknown[]>(KLINES_TTL_MS, now)
  const tradesCache = ttlCache<Trade[]>(TRADES_TTL_MS, now)

  const getRules = () => rulesCache.get('all', async () => parseRules(await client.publicGet('/api/v3/exchangeInfo', { symbols: JSON.stringify(symbols) })))
  const getKlines = (symbol: string) => klinesCache.get(symbol, () => client.publicGet<unknown[]>('/api/v3/klines', { symbol, interval: CHART_INTERVAL, limit: CHART_LIMIT }))
  const getTrades = (symbol: string) => tradesCache.get(symbol, () => client.signed<Trade[]>('GET', '/api/v3/myTrades', { symbol, limit: 500 }))

  /** The holding per pair at the last snapshot: when it changed, new fills are fetched at once. */
  const lastSize = new Map<string, number>()

  async function positionFor(r: SymbolRules, free: number, locked: number, mark: number): Promise<VenuePosition> {
    const size = free + locked
    if (lastSize.get(r.symbol) !== size) tradesCache.drop(r.symbol)
    lastSize.set(r.symbol, size)
    const [orders, history, candles] = await Promise.all([
      client.signed<RawOrder[]>('GET', '/api/v3/openOrders', { symbol: r.symbol }),
      getTrades(r.symbol).catch(() => [] as Trade[]),
      getKlines(r.symbol).catch(() => [] as unknown[]),
    ])
    const protective = protectiveOrders(orders)
    const stops = protective.filter((o) => o.kind === 'stop' && o.stopPrice > 0)
    // The stop closest to the price is the one that fires first.
    const stop = stops.length > 0 ? Math.max(...stops.map((o) => o.stopPrice)) : null
    const entry = averageEntry(history, r.base, size)
    // What your stops cover, and what they would cost from here if they fired now.
    const covered = Math.min(size, stops.reduce((n, o) => n + o.quantity, 0))
    const atStake = stops.reduce((n, o) => n + Math.max(0, mark - o.stopPrice) * o.quantity, 0)
    return {
      id: `${venueId}:${r.symbol}`,
      venue: venueId,
      venueLabel: label,
      badge,
      writable: true,
      symbol: r.base,
      quote: r.quote,
      side: 'long',
      size,
      sizeText: formatQty(size),
      entryPrice: entry,
      markPrice: mark,
      pnl: entry === null ? null : (mark - entry) * size,
      pnlPct: entry === null ? null : movePct('long', entry, mark),
      leverage: null,
      marginMode: 'spot',
      marginUsed: null,
      risk: stop === null ? NO_RISK_LINE : { kind: 'stop', price: stop, distance: distanceTo('long', mark, stop), quantity: covered, amount: atStake },
      stopPrice: stop,
      takeProfitPrice: lowestTarget(protective),
      chart: candlesFromKlines(candles, now(), `binance-${r.symbol}`),
      // On spot, an open stop or take profit locks the coins it would sell.
      trading: { pair: r.symbol, step: r.step, minQty: r.minQty, minNotional: r.minNotional, tick: r.tick, free, protective, locksUnits: true, positionSide: null },
      fills: history.map((t) => toFill(t, r.base, r.quote)).sort((a, b) => a.time - b.time),
    }
  }

  async function snapshot(): Promise<VenueSnapshot> {
    try {
      const [ruleMap, account, prices] = await Promise.all([
        getRules(),
        client.signed<{ balances?: Array<{ asset: string; free: string; locked: string }> }>('GET', '/api/v3/account', { omitZeroBalances: true }),
        client.publicGet<Array<{ symbol: string; price: string }>>('/api/v3/ticker/price', { symbols: JSON.stringify(symbols) }),
      ])
      const balances = new Map((account.balances ?? []).map((b) => [b.asset, b]))
      const markOf = new Map(prices.map((p) => [p.symbol, Number(p.price)]))
      const held = symbols.flatMap((symbol) => {
        const r = ruleMap.get(symbol)
        const mark = markOf.get(symbol)
        const b = r ? balances.get(r.base) : undefined
        if (!r || !b || !mark) return []
        const free = Number(b.free)
        const locked = Number(b.locked)
        // Dust below the exchange minimum cannot be sold, so it is not a position.
        if ((free + locked) * mark < Math.max(r.minNotional, 1)) return []
        return [{ r, free, locked, mark }]
      })
      const positions = await Promise.all(held.map((h) => positionFor(h.r, h.free, h.locked, h.mark)))
      return { positions, status: { venue: venueId, label, configured: true, ok: true, message: positions.length === 0 ? `Nothing held in ${symbols.join(', ')}` : null } }
    } catch (error: unknown) {
      const message = error instanceof BinanceError ? error.message : 'Binance testnet failed'
      return { positions: [], status: { venue: venueId, label, configured: true, ok: false, message } }
    }
  }

  async function cancel(pair: string, orderId: number): Promise<void> {
    try {
      await client.signed('DELETE', '/api/v3/order', { symbol: pair, orderId })
    } catch (error: unknown) {
      // -2011: the order is already gone (filled or cancelled), which is what we wanted.
      if (!(error instanceof BinanceError) || error.code !== -2011) throw error
    }
  }

  /** STOP_LOSS or TAKE_PROFIT sell: a market sell once the stop price trades. */
  /** Binance's own id and status for an order, when the answer carried them. */
  type Placed = { readonly orderId?: number; readonly status?: string }
  const idOf = (answer: { orderId?: unknown; status?: unknown }): Placed => ({
    ...(typeof answer.orderId === 'number' ? { orderId: answer.orderId } : {}),
    ...(typeof answer.status === 'string' ? { status: answer.status } : {}),
  })

  async function placeProtective(pair: string, leg: ProtectiveLeg): Promise<Placed> {
    const answer = await client.signed<{ orderId?: unknown; status?: unknown }>('POST', '/api/v3/order', {
      symbol: pair,
      side: 'SELL',
      type: leg.kind === 'stop' ? 'STOP_LOSS' : 'TAKE_PROFIT',
      quantity: leg.quantity,
      stopPrice: leg.stopPrice,
      newOrderRespType: 'RESULT',
    })
    return idOf(answer ?? {})
  }

  /** Places each leg and says which ones made it; one failure does not stop the others. */
  async function placeAll(pair: string, legs: readonly ProtectiveLeg[]): Promise<ProtectionResult[]> {
    const out: ProtectionResult[] = []
    for (const leg of legs) {
      const placed = await placeProtective(pair, leg).then(
        (ids) => ({ ok: true, ...ids }),
        () => ({ ok: false }),
      )
      out.push({ kind: leg.kind, stopPrice: Number(leg.stopPrice), quantity: leg.quantity, ...placed })
    }
    return out
  }

  /** The order failed after protective orders were lifted: set them again and say so in the error. */
  async function failWithPutBack(pair: string, lifted: readonly CancelledOrder[], error: unknown): Promise<never> {
    const back = await placeAll(pair, lifted)
    if (lifted.length === 0) throw error instanceof BinanceError ? error : new BinanceError('Binance testnet failed', 0, null)
    const reason = (error instanceof BinanceError ? error.message : 'Binance testnet failed').replace(/\.+$/, '')
    // What happened to the stop comes first: the lens shows two lines of this message.
    throw new BinanceError(`${putBackSentence(back)} ${reason}.`, error instanceof BinanceError ? error.status : 0, error instanceof BinanceError ? error.code : null, error instanceof BinanceError && error.noAnswer)
  }

  type SaleAnswer = { orderId?: number; executedQty?: string; cummulativeQuoteQty?: string; fills?: Array<{ price: string; qty: string }>; status?: string }

  /**
   * MARKET sell tagged with the plan's client order id. When the answer is lost on the way back,
   * the order is looked up by that id: filled means filled, unknown means it was never placed.
   */
  async function sell(action: PlanAction): Promise<SaleAnswer> {
    try {
      return await client.signed<SaleAnswer>('POST', '/api/v3/order', { symbol: action.pair, side: 'SELL', type: 'MARKET', quantity: action.quantity, newClientOrderId: action.clientOrderId, newOrderRespType: 'FULL' })
    } catch (error: unknown) {
      if (!(error instanceof BinanceError) || !error.noAnswer) throw error
      let found: SaleAnswer
      try {
        found = await client.signed<SaleAnswer>('GET', '/api/v3/order', { symbol: action.pair, origClientOrderId: action.clientOrderId })
      } catch (lookup: unknown) {
        if (lookup instanceof BinanceError && lookup.code === UNKNOWN_ORDER) throw new BinanceError('Binance testnet did not answer and has no such order: nothing was sold', 0, null)
        throw new BinanceError('No answer from Binance testnet: the sale may have gone through. Check before you try again.', 0, null, true)
      }
      return found
    }
  }

  async function execute(action: PlanAction): Promise<ExecResult> {
    // Spot holdings are longs: a BUY could only open or grow a position, never reduce one.
    if (action.side !== 'SELL') throw new BinanceError('Refused: on spot Margin only sells what you hold', 0, null)
    if (!symbols.includes(action.pair)) throw new BinanceError(`Refused: ${action.pair} is not one of your Margin symbols`, 0, null)
    const lifted: CancelledOrder[] = []
    try {
      for (const order of action.cancel) {
        await cancel(action.pair, order.orderId)
        lifted.push(order)
      }
    } catch (error: unknown) {
      return failWithPutBack(action.pair, lifted, error)
    }
    tradesCache.drop(action.pair)
    if (action.kind === 'market') {
      let result: SaleAnswer
      try {
        result = await sell(action)
        if (!(Number(result.executedQty ?? 0) > 0)) throw new BinanceError('Not filled: the testnet order book had no buyers', 0, null)
      } catch (error: unknown) {
        return failWithPutBack(action.pair, lifted, error)
      }
      const executed = Number(result.executedQty)
      const quoteQty = Number(result.cummulativeQuoteQty ?? 0)
      const fills = result.fills ?? []
      const filledQty = fills.reduce((n, f) => n + Number(f.qty), 0)
      const avg = filledQty > 0 ? fills.reduce((n, f) => n + Number(f.price) * Number(f.qty), 0) / filledQty : quoteQty / executed
      // What stays open gets its stop back, on the coins that are left.
      const protection = await placeAll(action.pair, action.restore)
      return { kind: 'filled', side: 'SELL', quantity: result.executedQty ?? action.quantity, symbol: action.symbol, avgPrice: avg, notional: quoteQty || avg * executed, quote: action.quote, venueLabel: label, protection, ...idOf(result) }
    }
    if (!action.stopPrice) return failWithPutBack(action.pair, lifted, new BinanceError('Refused: a stop or take profit needs a price', 0, null))
    let placed: Placed
    try {
      placed = await placeProtective(action.pair, { kind: action.kind, stopPrice: action.stopPrice, quantity: action.quantity })
    } catch (error: unknown) {
      return failWithPutBack(action.pair, lifted, error)
    }
    return { kind: 'set', what: action.kind, stopPrice: Number(action.stopPrice), quantity: action.quantity, symbol: action.symbol, venueLabel: label, ...placed }
  }

  return { id: venueId, label, writable: true, snapshot, execute }
}
