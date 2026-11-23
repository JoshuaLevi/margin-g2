// DEMO (?demo=1): a small in-memory Binance spot testnet, so DEMO runs the real spot path (the spot
// venue, the planner, lift-sell-restore, session P&L) on made-up prices, and nothing leaves the
// server. It answers the endpoints Margin uses, in the shapes testnet.binance.vision returns (the
// same shapes as test/fixtures.ts). State lives per device in the store.
//
// The made-up wearer bought 0.15 BTC earlier (two fills, entry 61,600) and has a stop at 60,000 on
// all of it. The price slides from 61,850 towards 61,000 in the first 25 seconds, so the stop comes
// within the 2 % alert, and then sways around 61,000 without ever reaching the stop. DEMO stops
// never fire.
import type { Store } from '@headsup/server/store'
import type { HttpFetch, HttpResponse } from './binance/client'

export const DEMO_PAIR = 'BTCUSDT'
const STEP = '0.00001000'
const TICK = '0.01000000'
const START = 61_850
const FLOOR = 61_000
/** Seconds the price takes to slide from the start to the alert zone. */
export const DRIFT_S = 25
const CANDLE_S = 10

const smooth = (x: number): number => x * x * (3 - 2 * x)

/** The made-up BTC price, t seconds into the session. Slow waves only: 10 s candles turn fast wiggles into a zigzag. */
export function demoBtcPrice(t: number): number {
  const before = t < 0 ? Math.min(-t, 600) * 1.5 : 0
  const slide = START - (START - FLOOR) * smooth(Math.min(1, Math.max(0, t / DRIFT_S)))
  const sway = t > DRIFT_S ? 120 * Math.sin((t - DRIFT_S) / 6) : 0
  return Math.round((before + slide + sway + 20 * Math.sin(t / 3.5)) * 100) / 100
}

interface Order {
  readonly orderId: number
  readonly clientOrderId: string
  readonly type: 'MARKET' | 'STOP_LOSS' | 'TAKE_PROFIT'
  readonly stopPrice: string
  readonly origQty: string
  readonly executedQty: string
  readonly cummulativeQuoteQty: string
  readonly status: 'NEW' | 'FILLED' | 'CANCELED'
  readonly time: number
}

interface Trade {
  readonly id: number
  readonly orderId: number
  readonly price: string
  readonly qty: string
  readonly time: number
  readonly isBuyer: boolean
}

export interface DemoExchangeState {
  readonly startedAt: number
  readonly nextId: number
  readonly btc: { readonly free: number; readonly locked: number }
  readonly usdt: number
  readonly orders: readonly Order[]
  readonly trades: readonly Trade[]
}

const round8 = (n: number): number => Math.round(n * 1e8) / 1e8
const fixed = (n: number): string => n.toFixed(8)

export function seedDemo(now: number): DemoExchangeState {
  return {
    startedAt: now,
    nextId: 100,
    btc: { free: 0, locked: 0.15 },
    usdt: 5_000,
    orders: [{ orderId: 1, clientOrderId: 'web_demo_stop', type: 'STOP_LOSS', stopPrice: '60000.00000000', origQty: '0.15000000', executedQty: '0.00000000', cummulativeQuoteQty: '0.00000000', status: 'NEW', time: now - 1_800_000 }],
    trades: [
      { id: 1, orderId: 2, price: '61200.00000000', qty: '0.10000000', time: now - 3 * 3_600_000, isBuyer: true },
      { id: 2, orderId: 3, price: '62400.00000000', qty: '0.05000000', time: now - 2 * 3_600_000, isBuyer: true },
    ],
  }
}

const key = (deviceId: string) => `demo:${deviceId}`

export async function resetDemoExchange(store: Store, deviceId: string, now: number): Promise<DemoExchangeState> {
  const state = seedDemo(now)
  await store.set(key(deviceId), state)
  return state
}

async function load(store: Store, deviceId: string, now: number): Promise<DemoExchangeState> {
  const saved = await store.get<DemoExchangeState>(key(deviceId))
  // A DEMO state from an older version of Margin has no balances: start a fresh one.
  return saved && saved.btc && Array.isArray(saved.orders) ? saved : resetDemoExchange(store, deviceId, now)
}

function answer(status: number, body: unknown): HttpResponse {
  return { ok: status >= 200 && status < 300, status, json: async () => structuredClone(body) }
}

const refuse = (code: number, msg: string) => answer(400, { code, msg })

function orderJson(o: Order, now: number) {
  return { symbol: DEMO_PAIR, orderId: o.orderId, orderListId: -1, clientOrderId: o.clientOrderId, price: '0.00000000', origQty: o.origQty, executedQty: o.executedQty, cummulativeQuoteQty: o.cummulativeQuoteQty, status: o.status, timeInForce: 'GTC', type: o.type, side: 'SELL', stopPrice: o.stopPrice, icebergQty: '0.00000000', time: o.time, updateTime: now, isWorking: o.status === 'NEW', workingTime: o.time, origQuoteOrderQty: '0.00000000', selfTradePreventionMode: 'EXPIRE_MAKER' }
}

function klines(state: DemoExchangeState, now: number, limit: number): unknown[] {
  const t = (now - state.startedAt) / 1000
  const last = Math.floor(t / CANDLE_S)
  return Array.from({ length: limit }, (_, i) => {
    const n = last - limit + 1 + i
    const open = state.startedAt + n * CANDLE_S * 1000
    const close = fixed(demoBtcPrice((n + 1) * CANDLE_S))
    return [open, close, close, close, close, '1.00000000', open + CANDLE_S * 1000 - 1, '0', 1, '0', '0', '0']
  })
}

const EXCHANGE_INFO = {
  timezone: 'UTC',
  symbols: [
    {
      symbol: DEMO_PAIR,
      status: 'TRADING',
      baseAsset: 'BTC',
      quoteAsset: 'USDT',
      filters: [
        { filterType: 'PRICE_FILTER', minPrice: TICK, maxPrice: '1000000.00000000', tickSize: TICK },
        { filterType: 'LOT_SIZE', minQty: STEP, maxQty: '9000.00000000', stepSize: STEP },
        { filterType: 'NOTIONAL', minNotional: '5.00000000', applyMinToMarket: true, maxNotional: '9000000.00000000', applyMaxToMarket: false, avgPriceMins: 5 },
      ],
    },
  ],
}

/** The in-memory testnet for one device, as an HttpFetch for the real Binance client. */
export function createDemoExchange(store: Store, deviceId: string, now: () => number): { readonly fetch: HttpFetch } {
  async function handle(method: string, url: URL): Promise<HttpResponse> {
    const at = now()
    const q = url.searchParams
    const state = await load(store, deviceId, at)
    const price = demoBtcPrice((at - state.startedAt) / 1000)
    const save = (next: DemoExchangeState) => store.set(key(deviceId), next)
    const route = `${method} ${url.pathname}`
    if (route === 'GET /api/v3/time') return answer(200, { serverTime: at })
    if (route === 'GET /api/v3/exchangeInfo') return answer(200, EXCHANGE_INFO)
    if (route === 'GET /api/v3/ticker/price') return answer(200, [{ symbol: DEMO_PAIR, price: fixed(price) }])
    if (route === 'GET /api/v3/klines') return answer(200, klines(state, at, Math.min(1000, Number(q.get('limit') ?? 31))))
    if (route === 'GET /api/v3/account') {
      const balances = [
        { asset: 'BTC', free: fixed(state.btc.free), locked: fixed(state.btc.locked) },
        { asset: 'USDT', free: fixed(state.usdt), locked: fixed(0) },
      ].filter((b) => Number(b.free) + Number(b.locked) > 0)
      return answer(200, { makerCommission: 0, takerCommission: 0, canTrade: true, canWithdraw: false, canDeposit: false, accountType: 'SPOT', balances, permissions: ['SPOT'], uid: 0 })
    }
    if (q.get('symbol') !== DEMO_PAIR && url.pathname !== '/api/v3/account') return refuse(-1121, 'Invalid symbol.')
    if (route === 'GET /api/v3/openOrders') return answer(200, state.orders.filter((o) => o.status === 'NEW').map((o) => orderJson(o, at)))
    if (route === 'GET /api/v3/myTrades') {
      return answer(200, state.trades.map((t) => ({ symbol: DEMO_PAIR, id: t.id, orderId: t.orderId, orderListId: -1, price: t.price, qty: t.qty, quoteQty: fixed(Number(t.price) * Number(t.qty)), commission: '0.00000000', commissionAsset: t.isBuyer ? 'BTC' : 'USDT', time: t.time, isBuyer: t.isBuyer, isMaker: false, isBestMatch: true })))
    }
    if (route === 'GET /api/v3/order') {
      const found = state.orders.find((o) => o.clientOrderId === q.get('origClientOrderId') || String(o.orderId) === q.get('orderId'))
      return found ? answer(200, orderJson(found, at)) : refuse(-2013, 'Order does not exist.')
    }
    if (route === 'DELETE /api/v3/order') {
      const found = state.orders.find((o) => String(o.orderId) === q.get('orderId') && o.status === 'NEW')
      if (!found) return refuse(-2011, 'Unknown order sent.')
      const qty = Number(found.origQty)
      await save({ ...state, btc: { free: round8(state.btc.free + qty), locked: round8(state.btc.locked - qty) }, orders: state.orders.map((o) => (o === found ? { ...o, status: 'CANCELED' as const } : o)) })
      return answer(200, { ...orderJson({ ...found, status: 'CANCELED' }, at), origClientOrderId: found.clientOrderId })
    }
    if (route === 'POST /api/v3/order') {
      // Margin never buys; the spot venue refuses a BUY before it gets here.
      if (q.get('side') !== 'SELL') return refuse(-1013, 'DEMO only sells what you hold.')
      const qty = Number(q.get('quantity'))
      if (!(qty > 0)) return refuse(-1013, 'Invalid quantity.')
      if (qty > state.btc.free + 1e-12) return refuse(-2010, 'Account has insufficient balance for requested action.')
      const id = state.nextId
      const clientOrderId = q.get('newClientOrderId') ?? `demo_${id}`
      const type = q.get('type')
      if (type === 'MARKET') {
        const order: Order = { orderId: id, clientOrderId, type: 'MARKET', stopPrice: fixed(0), origQty: fixed(qty), executedQty: fixed(qty), cummulativeQuoteQty: fixed(qty * price), status: 'FILLED', time: at }
        const trade: Trade = { id: id + 1, orderId: id, price: fixed(price), qty: fixed(qty), time: at, isBuyer: false }
        await save({ ...state, nextId: id + 2, btc: { ...state.btc, free: round8(state.btc.free - qty) }, usdt: round8(state.usdt + qty * price), orders: [...state.orders, order], trades: [...state.trades, trade] })
        return answer(200, { ...orderJson(order, at), transactTime: at, fills: [{ price: fixed(price), qty: fixed(qty), commission: '0.00000000', commissionAsset: 'USDT', tradeId: trade.id }] })
      }
      if (type !== 'STOP_LOSS' && type !== 'TAKE_PROFIT') return refuse(-1116, 'Invalid orderType.')
      const stop = Number(q.get('stopPrice'))
      if (type === 'STOP_LOSS' ? !(stop < price) : !(stop > price)) return refuse(-2010, 'Order would trigger immediately.')
      const order: Order = { orderId: id, clientOrderId, type, stopPrice: fixed(stop), origQty: fixed(qty), executedQty: fixed(0), cummulativeQuoteQty: fixed(0), status: 'NEW', time: at }
      await save({ ...state, nextId: id + 1, btc: { free: round8(state.btc.free - qty), locked: round8(state.btc.locked + qty) }, orders: [...state.orders, order] })
      return answer(200, { symbol: DEMO_PAIR, orderId: id, orderListId: -1, clientOrderId, transactTime: at })
    }
    return answer(404, { code: -1, msg: `DEMO has no ${route}` })
  }

  return { fetch: (url, init) => handle(init.method, new URL(url)) }
}
