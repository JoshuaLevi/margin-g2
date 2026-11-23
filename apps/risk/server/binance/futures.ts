// Binance USD-M futures testnet as a Margin venue (optional, BINANCE_MARKET=futures): positions with
// leverage and a liquidation price. Its testnet needs a Binance login, which Binance refuses in
// some countries (the Netherlands among them); there the spot venue is the path. Endpoints (developers.binance.com, USD-M
// futures; response shapes from Binance's connector @binance/derivatives-trading-usds-futures):
//   GET    /fapi/v1/exchangeInfo     public, cached 1 h   LOT_SIZE, MARKET_LOT_SIZE, PRICE_FILTER
//   GET    /fapi/v1/klines           public, cached 15 s  candles for the chart (5 m)
//   GET    /fapi/v3/positionRisk     signed               positions, mark, liquidation, PnL, margin
//   GET    /fapi/v1/symbolConfig     signed, cached 60 s  leverage and margin type (not in v3)
//   GET    /fapi/v1/openAlgoOrders   signed               your stop and take profit
//   POST   /fapi/v1/order            signed               MARKET, reduceOnly (one-way) or positionSide (hedge)
//   GET    /fapi/v1/order            signed               fill price when the order answer has none
//   POST   /fapi/v1/algoOrder        signed               STOP_MARKET / TAKE_PROFIT_MARKET, closePosition
//   DELETE /fapi/v1/algoOrder        signed               cancel a replaced stop or take profit
// Conditional orders (STOP_MARKET, TAKE_PROFIT_MARKET, ...) moved to the Algo Service (USD-M
// futures change log), so stops go through /fapi/v1/algoOrder, not /fapi/v1/order.
import { formatQty } from '../../shared/format'
import { riskLine } from '../../shared/risk'
import type { ExecResult } from '../../shared/types'
import type { CancelledOrder, PlanAction, ProtectiveOrder, Venue, VenuePosition, VenueSnapshot } from '../venues'
import { BinanceError, UNKNOWN_ORDER, type BinanceClient } from './client'
import { candlesFromKlines, CHART_INTERVAL, CHART_LIMIT, putBackSentence, ttlCache } from './numbers'

export const FUTURES_LABEL = 'Binance TESTNET'
const RULES_TTL_MS = 60 * 60_000
const CONFIG_TTL_MS = 60_000
const KLINES_TTL_MS = 15_000
const MAX_POSITIONS = 8

export interface FuturesRules {
  readonly symbol: string
  readonly base: string
  readonly quote: string
  /** MARKET_LOT_SIZE step when present (market closes), else LOT_SIZE. */
  readonly step: string
  readonly minQty: number
  readonly tick: string
}

type Filter = { filterType?: string; stepSize?: string; minQty?: string; tickSize?: string }
type SymbolInfo = { symbol?: string; baseAsset?: string; quoteAsset?: string; marginAsset?: string; filters?: Filter[] }

export function parseFuturesRules(info: unknown): Map<string, FuturesRules> {
  const out = new Map<string, FuturesRules>()
  for (const s of (info as { symbols?: SymbolInfo[] } | null)?.symbols ?? []) {
    if (!s.symbol || !s.baseAsset) continue
    const f = (type: string) => s.filters?.find((x) => x.filterType === type)
    const lot = f('MARKET_LOT_SIZE')?.stepSize && Number(f('MARKET_LOT_SIZE')!.stepSize) > 0 ? f('MARKET_LOT_SIZE')! : f('LOT_SIZE')
    out.set(s.symbol, {
      symbol: s.symbol,
      base: s.baseAsset,
      quote: s.marginAsset ?? s.quoteAsset ?? 'USDT',
      step: lot?.stepSize ?? '0.001',
      minQty: Number(lot?.minQty ?? 0),
      tick: f('PRICE_FILTER')?.tickSize ?? '0.01',
    })
  }
  return out
}

export type RawPosition = {
  symbol?: string
  positionSide?: string
  positionAmt?: string
  entryPrice?: string
  markPrice?: string
  unRealizedProfit?: string
  liquidationPrice?: string
  isolatedMargin?: string
  positionInitialMargin?: string
}

export type RawAlgo = {
  algoId?: number
  orderType?: string
  symbol?: string
  side?: string
  positionSide?: string
  quantity?: string
  triggerPrice?: string
  closePosition?: boolean
  reduceOnly?: boolean
}

type SymbolConfig = { symbol?: string; marginType?: string; leverage?: number }

/** Open conditional orders that would close (part of) this position. */
export function futuresProtective(algos: readonly RawAlgo[], symbol: string, positionSide: string, closingSide: 'BUY' | 'SELL', size: number): ProtectiveOrder[] {
  return algos
    .filter((a) => a.symbol === symbol && a.side === closingSide && (a.positionSide ?? 'BOTH') === positionSide && typeof a.algoId === 'number')
    .flatMap((a) => {
      const type = a.orderType ?? ''
      const kind = /^(STOP_MARKET|STOP)$/.test(type) ? ('stop' as const) : /^(TAKE_PROFIT_MARKET|TAKE_PROFIT)$/.test(type) ? ('takeProfit' as const) : null
      if (!kind) return []
      return [{ orderId: a.algoId!, kind, stopPrice: Number(a.triggerPrice ?? 0), quantity: a.closePosition ? size : Number(a.quantity ?? 0) }]
    })
}

/** The protective order of this kind that fires first: the highest stop of a long, the lowest of a short. */
function nearest(orders: readonly ProtectiveOrder[], kind: ProtectiveOrder['kind'], long: boolean): number | null {
  const prices = orders.filter((o) => o.kind === kind && o.stopPrice > 0).map((o) => o.stopPrice)
  if (prices.length === 0) return null
  const pickHigh = kind === 'stop' ? long : !long
  return pickHigh ? Math.max(...prices) : Math.min(...prices)
}

export function toFuturesPosition(p: RawPosition, r: FuturesRules | undefined, config: SymbolConfig | undefined, algos: readonly RawAlgo[], chart: VenuePosition['chart']): VenuePosition | null {
  const amt = Number(p.positionAmt)
  if (!p.symbol || !Number.isFinite(amt) || amt === 0) return null
  const positionSide = (p.positionSide === 'LONG' || p.positionSide === 'SHORT' ? p.positionSide : 'BOTH') as 'BOTH' | 'LONG' | 'SHORT'
  const side = positionSide === 'LONG' ? 'long' : positionSide === 'SHORT' ? 'short' : amt > 0 ? 'long' : 'short'
  const size = Math.abs(amt)
  const mark = Number(p.markPrice)
  const liqRaw = Number(p.liquidationPrice)
  const liq = liqRaw > 0 ? liqRaw : null
  const isolated = config?.marginType?.toUpperCase() === 'ISOLATED' || Number(p.isolatedMargin) > 0
  const margin = isolated ? Number(p.isolatedMargin) : Number(p.positionInitialMargin)
  const pnl = Number(p.unRealizedProfit)
  const closingSide = side === 'long' ? 'SELL' : 'BUY'
  const protective = futuresProtective(algos, p.symbol, positionSide, closingSide, size)
  const base = r?.base ?? p.symbol.replace(/(USDT|USDC)$/, '')
  return {
    id: positionSide === 'BOTH' ? `binance:${p.symbol}` : `binance:${p.symbol}:${positionSide}`,
    venue: 'binance',
    venueLabel: FUTURES_LABEL,
    badge: 'TESTNET',
    writable: true,
    symbol: base,
    quote: r?.quote ?? 'USDT',
    side,
    size,
    sizeText: formatQty(size),
    entryPrice: Number(p.entryPrice) > 0 ? Number(p.entryPrice) : null,
    markPrice: mark,
    pnl: Number.isFinite(pnl) ? pnl : null,
    pnlPct: margin > 0 && Number.isFinite(pnl) ? pnl / margin : null,
    leverage: config?.leverage ?? null,
    marginMode: isolated ? 'isolated' : 'cross',
    marginUsed: margin > 0 ? margin : null,
    risk: riskLine('liq', side, mark, liq, size),
    stopPrice: nearest(protective, 'stop', side === 'long'),
    takeProfitPrice: nearest(protective, 'takeProfit', side === 'long'),
    chart,
    // Reduce-only orders are exempt from Binance's own minimum here; Binance still checks it.
    trading: r ? { pair: p.symbol, step: r.step, minQty: r.minQty, minNotional: 0, tick: r.tick, free: size, protective, locksUnits: false, positionSide } : null,
  }
}

export interface FuturesVenueOptions {
  readonly client: BinanceClient
  readonly now?: () => number
}

export function createFuturesVenue(options: FuturesVenueOptions): Venue {
  const { client } = options
  const now = options.now ?? Date.now
  const rulesCache = ttlCache<Map<string, FuturesRules>>(RULES_TTL_MS, now)
  const configCache = ttlCache<Map<string, SymbolConfig>>(CONFIG_TTL_MS, now)
  const klinesCache = ttlCache<unknown[]>(KLINES_TTL_MS, now)

  const getRules = () => rulesCache.get('all', async () => parseFuturesRules(await client.publicGet('/fapi/v1/exchangeInfo')))
  const getConfigs = () =>
    configCache.get('all', async () => new Map((await client.signed<SymbolConfig[]>('GET', '/fapi/v1/symbolConfig')).filter((c) => c.symbol).map((c) => [c.symbol!, c])))
  const getKlines = (symbol: string) => klinesCache.get(symbol, () => client.publicGet<unknown[]>('/fapi/v1/klines', { symbol, interval: CHART_INTERVAL, limit: CHART_LIMIT }))

  async function snapshot(): Promise<VenueSnapshot> {
    try {
      const [rules, raw, algos, configs] = await Promise.all([
        getRules(),
        client.signed<RawPosition[]>('GET', '/fapi/v3/positionRisk'),
        client.signed<RawAlgo[]>('GET', '/fapi/v1/openAlgoOrders').catch(() => [] as RawAlgo[]),
        getConfigs().catch(() => new Map<string, SymbolConfig>()),
      ])
      const open = raw.filter((p) => Number(p.positionAmt) !== 0 && p.symbol)
      const positions = (
        await Promise.all(
          open.map(async (p) => {
            const candles = await getKlines(p.symbol!).catch(() => [] as unknown[])
            return toFuturesPosition(p, rules.get(p.symbol!), configs.get(p.symbol!), algos, candlesFromKlines(candles, now(), `binance-${p.symbol}`))
          }),
        )
      )
        .filter((p): p is VenuePosition => p !== null)
        .sort((a, b) => (a.risk.distance ?? Infinity) - (b.risk.distance ?? Infinity))
        .slice(0, MAX_POSITIONS)
      return { positions, status: { venue: 'binance', label: FUTURES_LABEL, configured: true, ok: true, message: positions.length === 0 ? 'No open futures positions on the testnet' : null } }
    } catch (error: unknown) {
      const message = error instanceof BinanceError ? error.message : 'Binance futures testnet failed'
      return { positions: [], status: { venue: 'binance', label: FUTURES_LABEL, configured: true, ok: false, message } }
    }
  }

  async function cancel(algoId: number): Promise<void> {
    try {
      await client.signed('DELETE', '/fapi/v1/algoOrder', { algoId })
    } catch (error: unknown) {
      // Already triggered or cancelled is what we wanted.
      if (!(error instanceof BinanceError) || (error.code !== -2011 && error.code !== -2013)) throw error
    }
  }

  /** One-way mode: reduceOnly. Hedge mode: positionSide (reduceOnly cannot be sent there). */
  const reduceParams = (action: PlanAction) => (action.positionSide === 'LONG' || action.positionSide === 'SHORT' ? { positionSide: action.positionSide } : { reduceOnly: 'true' })

  /** STOP_MARKET or TAKE_PROFIT_MARKET with closePosition: it closes whatever is open when it fires. */
  async function placeAlgo(action: Pick<PlanAction, 'pair' | 'side' | 'positionSide'>, kind: 'stop' | 'takeProfit', triggerPrice: string): Promise<{ orderId?: number; status?: string }> {
    const answer = await client.signed<{ algoId?: unknown; algoStatus?: unknown }>('POST', '/fapi/v1/algoOrder', {
      algoType: 'CONDITIONAL',
      symbol: action.pair,
      side: action.side,
      ...(action.positionSide === 'LONG' || action.positionSide === 'SHORT' ? { positionSide: action.positionSide } : {}),
      type: kind === 'stop' ? 'STOP_MARKET' : 'TAKE_PROFIT_MARKET',
      triggerPrice,
      workingType: 'MARK_PRICE',
      // closePosition closes whatever is open when it fires and can never add to it.
      closePosition: 'true',
      priceProtect: 'true',
      newOrderRespType: 'RESULT',
    })
    // A conditional order lives in the Algo service: its id and status are algoId and algoStatus.
    return {
      ...(typeof answer?.algoId === 'number' ? { orderId: answer.algoId } : {}),
      ...(typeof answer?.algoStatus === 'string' ? { status: answer.algoStatus } : {}),
    }
  }

  /** The order failed after stops were lifted: set them again and say so in the error. */
  async function failWithPutBack(action: PlanAction, lifted: readonly CancelledOrder[], error: unknown): Promise<never> {
    const back: Array<{ kind: 'stop' | 'takeProfit'; stopPrice: number; ok: boolean }> = []
    for (const o of lifted) {
      const ok = await placeAlgo(action, o.kind, o.stopPrice).then(
        () => true,
        () => false,
      )
      back.push({ kind: o.kind, stopPrice: Number(o.stopPrice), ok })
    }
    if (lifted.length === 0) throw error instanceof BinanceError ? error : new BinanceError('Binance futures testnet failed', 0, null)
    const reason = (error instanceof BinanceError ? error.message : 'Binance futures testnet failed').replace(/\.+$/, '')
    // What happened to the stop comes first: the lens shows two lines of this message.
    throw new BinanceError(`${putBackSentence(back)} ${reason}.`, error instanceof BinanceError ? error.status : 0, error instanceof BinanceError ? error.code : null, error instanceof BinanceError && error.noAnswer)
  }

  type CloseAnswer = { orderId?: number; avgPrice?: string; executedQty?: string; cumQuote?: string; status?: string }

  /** Reduce-only MARKET close tagged with the plan's client order id; a lost answer is looked up by it. */
  async function close(action: PlanAction): Promise<CloseAnswer> {
    try {
      return await client.signed<CloseAnswer>('POST', '/fapi/v1/order', {
        symbol: action.pair,
        side: action.side,
        type: 'MARKET',
        quantity: action.quantity,
        ...reduceParams(action),
        newClientOrderId: action.clientOrderId,
        newOrderRespType: 'RESULT',
      })
    } catch (error: unknown) {
      if (!(error instanceof BinanceError) || !error.noAnswer) throw error
      try {
        return await client.signed<CloseAnswer>('GET', '/fapi/v1/order', { symbol: action.pair, origClientOrderId: action.clientOrderId })
      } catch (lookup: unknown) {
        if (lookup instanceof BinanceError && lookup.code === UNKNOWN_ORDER) throw new BinanceError('Binance testnet did not answer and has no such order: nothing was closed', 0, null)
        throw new BinanceError('No answer from Binance testnet: the close may have gone through. Check before you try again.', 0, null, true)
      }
    }
  }

  async function execute(action: PlanAction): Promise<ExecResult> {
    // In hedge mode the side decides whether an order opens or closes: only the closing side passes.
    if ((action.positionSide === 'LONG' && action.side !== 'SELL') || (action.positionSide === 'SHORT' && action.side !== 'BUY')) {
      throw new BinanceError('Refused: that order would add to the position, Margin only reduces', 0, null)
    }
    const lifted: CancelledOrder[] = []
    try {
      for (const o of action.cancel) {
        await cancel(o.orderId)
        lifted.push(o)
      }
    } catch (error: unknown) {
      return failWithPutBack(action, lifted, error)
    }
    if (action.kind === 'market') {
      let avg: number
      let executed: number
      let quote: number
      let executedText: string | undefined
      let ids: { orderId?: number; status?: string } = {}
      try {
        const placed = await close(action)
        ids = { ...(placed.orderId !== undefined ? { orderId: placed.orderId } : {}), ...(placed.status ? { status: placed.status } : {}) }
        avg = Number(placed.avgPrice)
        executed = Number(placed.executedQty)
        quote = Number(placed.cumQuote)
        executedText = placed.executedQty
        if (!(avg > 0) && placed.orderId !== undefined) {
          const found = await client.signed<{ avgPrice?: string; executedQty?: string; cumQuote?: string }>('GET', '/fapi/v1/order', { symbol: action.pair, orderId: placed.orderId })
          avg = Number(found.avgPrice)
          executed = Number(found.executedQty)
          quote = Number(found.cumQuote)
        }
        if (!(executed > 0)) throw new BinanceError(`Not filled (${placed.status ?? 'no status'}): the testnet order book did not take it`, 0, null)
      } catch (error: unknown) {
        return failWithPutBack(action, lifted, error)
      }
      // A partial close keeps the closePosition stop, which covers whatever is left: nothing to set again.
      return { kind: 'filled', side: action.side, quantity: executedText ?? action.quantity, symbol: action.symbol, avgPrice: avg, notional: quote > 0 ? quote : avg * executed, quote: action.quote, venueLabel: FUTURES_LABEL, protection: [], ...ids }
    }
    if (!action.stopPrice) return failWithPutBack(action, lifted, new BinanceError('Refused: a stop or take profit needs a price', 0, null))
    let placed: { orderId?: number; status?: string }
    try {
      placed = await placeAlgo(action, action.kind, action.stopPrice)
    } catch (error: unknown) {
      return failWithPutBack(action, lifted, error)
    }
    return { kind: 'set', what: action.kind, stopPrice: Number(action.stopPrice), quantity: action.quantity, symbol: action.symbol, venueLabel: FUTURES_LABEL, ...placed }
  }

  return { id: 'binance', label: FUTURES_LABEL, writable: true, snapshot, execute }
}
