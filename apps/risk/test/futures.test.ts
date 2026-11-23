import { describe, expect, it } from 'vitest'
import { createBinanceClient } from '../server/binance/client'
import { createFuturesVenue, futuresProtective, parseFuturesRules } from '../server/binance/futures'
import { FUTURES_TESTNET_REST } from '../server/binance/guard'
import type { PlanAction } from '../server/venues'
import { planFor } from '../server/planner'
import { fakeHttp } from './fake-http'
import { futuresExchangeInfo, futuresRoutes, NOW, openAlgoOrders } from './fixtures'

const KEYS = { apiKey: 'test-api-key-1234567890', apiSecret: 'test-api-secret-0987654321' }

function venue(overrides = {}) {
  const http = fakeHttp(futuresRoutes(overrides))
  const client = createBinanceClient({ keys: KEYS, base: FUTURES_TESTNET_REST.demo, timePath: '/fapi/v1/time', fetch: http.fetch, now: () => NOW })
  return { venue: createFuturesVenue({ client, now: () => NOW }), http }
}

const params = (url: URL) => Object.fromEntries([...url.searchParams].filter(([k]) => !['timestamp', 'signature', 'recvWindow'].includes(k)))
const action = (over: Partial<PlanAction>): PlanAction => ({ kind: 'market', pair: 'BTCUSDT', symbol: 'BTC', quote: 'USDT', side: 'SELL', quantity: '0.1250', stopPrice: null, cancel: [], restore: [], positionSide: 'BOTH', reduceOnly: true, clientOrderId: 'margin-p1', ...over })

describe('futures rules', () => {
  it('uses the MARKET_LOT_SIZE step for market closes and the PRICE_FILTER tick', () => {
    expect(parseFuturesRules(futuresExchangeInfo).get('BTCUSDT')).toEqual({ symbol: 'BTCUSDT', base: 'BTC', quote: 'USDT', step: '0.0001', minQty: 0.0001, tick: '0.10' })
  })

  it('reads stop and take profit from open algo orders on the closing side only', () => {
    const p = futuresProtective(openAlgoOrders, 'BTCUSDT', 'BOTH', 'SELL', 0.25)
    expect(p).toEqual([
      { orderId: 3000000123, kind: 'stop', stopPrice: 59_500, quantity: 0.25 },
      { orderId: 3000000124, kind: 'takeProfit', stopPrice: 64_000, quantity: 0.25 },
    ])
    expect(futuresProtective(openAlgoOrders, 'BTCUSDT', 'BOTH', 'BUY', 0.25)).toEqual([])
    expect(futuresProtective(openAlgoOrders, 'ETHUSDT', 'BOTH', 'SELL', 1)).toEqual([])
  })
})

describe('futures venue snapshot', () => {
  it('turns positionRisk, symbolConfig and algo orders into positions with leverage and liquidation', async () => {
    const { venue: v, http } = venue()
    const snap = await v.snapshot()
    expect(snap.status).toMatchObject({ venue: 'binance', ok: true, label: 'Binance TESTNET' })
    expect(snap.positions.map((p) => p.id)).toEqual(['binance:BTCUSDT', 'binance:ETHUSDT'])
    const [btc, eth] = snap.positions
    expect(btc).toMatchObject({ symbol: 'BTC', side: 'long', size: 0.25, entryPrice: 62_000, markPrice: 61_000, pnl: -250, leverage: 20, marginMode: 'cross', marginUsed: 762.5, badge: 'TESTNET', writable: true, stopPrice: 59_500, takeProfitPrice: 64_000 })
    expect(btc!.pnlPct).toBeCloseTo(-250 / 762.5)
    expect(btc!.risk.kind).toBe('liq')
    expect(btc!.risk.distance).toBeCloseTo((61_000 - 59_100) / 61_000)
    expect(btc!.trading).toMatchObject({ pair: 'BTCUSDT', step: '0.0001', locksUnits: false, positionSide: 'BOTH', minNotional: 0 })
    expect(btc!.chart?.candles).toHaveLength(20)
    expect(btc!.chart?.candles[0]).toEqual({ open: expect.any(Number), high: expect.any(Number), low: expect.any(Number), close: expect.any(Number) })
    const kl = http.calls.find((c) => c.url.pathname === '/fapi/v1/klines')!
    expect([kl.url.searchParams.get('interval'), kl.url.searchParams.get('limit')]).toEqual(['5m', '21'])
    expect(eth).toMatchObject({ side: 'short', size: 4, leverage: 10, marginMode: 'isolated', marginUsed: 680, stopPrice: null })
    expect(eth!.risk.distance).toBeCloseTo((1_850.5 - 1_650) / 1_650)
    // Every call went to the futures testnet, signed calls with the key header.
    expect(http.calls.every((c) => c.url.host === 'demo-fapi.binance.com')).toBe(true)
    expect(http.calls.find((c) => c.url.pathname === '/fapi/v3/positionRisk')!.headers['X-MBX-APIKEY']).toBe(KEYS.apiKey)
  })

  it('keeps going without leverage when symbolConfig fails, and reports a failing positionRisk in plain words', async () => {
    const noConfig = await venue({ 'GET /fapi/v1/symbolConfig': () => ({ status: 500, body: { code: -1000, msg: 'busy' } }) }).venue.snapshot()
    expect(noConfig.positions[0]!.leverage).toBeNull()
    const down = await venue({ 'GET /fapi/v3/positionRisk': () => ({ status: 401, body: { code: -2015, msg: 'Invalid API-key, IP, or permissions for action.' } }) }).venue.snapshot()
    expect(down.positions).toEqual([])
    expect(down.status).toMatchObject({ ok: false, message: expect.stringMatching(/demo-fapi\.binance\.com\) refused the API key/) })
  })
})

describe('futures venue orders', () => {
  it('closes with a reduce-only MARKET order and reports the fill price', async () => {
    const { venue: v, http } = venue()
    const result = await v.execute!(action({}))
    const order = http.calls.find((c) => c.method === 'POST')!
    expect(order.url.pathname).toBe('/fapi/v1/order')
    expect(params(order.url)).toEqual({ symbol: 'BTCUSDT', side: 'SELL', type: 'MARKET', quantity: '0.1250', reduceOnly: 'true', newClientOrderId: 'margin-p1', newOrderRespType: 'RESULT' })
    expect(result).toEqual({ kind: 'filled', side: 'SELL', quantity: '0.1250', symbol: 'BTC', avgPrice: 60_990.5, notional: 7_623.81, quote: 'USDT', venueLabel: 'Binance TESTNET', protection: [], orderId: 777, status: 'FILLED' })
  })

  it('asks the order for its fill price when the answer has none', async () => {
    const { venue: v, http } = venue({
      'POST /fapi/v1/order': () => ({ orderId: 778, status: 'NEW', executedQty: '0', avgPrice: '0.00' }),
      'GET /fapi/v1/order': () => ({ orderId: 778, status: 'FILLED', executedQty: '0.1250', avgPrice: '60980.00', cumQuote: '7622.5' }),
    })
    const result = await v.execute!(action({}))
    expect(http.calls.find((c) => c.method === 'GET' && c.url.pathname === '/fapi/v1/order')!.url.searchParams.get('orderId')).toBe('778')
    expect(result).toMatchObject({ kind: 'filled', avgPrice: 60_980, notional: 7_622.5 })
  })

  it('in hedge mode sends positionSide instead of reduceOnly, and refuses an order that would add', async () => {
    const { venue: v, http } = venue()
    await v.execute!(action({ positionSide: 'LONG' }))
    expect(params(http.calls.find((c) => c.method === 'POST')!.url)).toMatchObject({ positionSide: 'LONG' })
    expect(http.calls.find((c) => c.method === 'POST')!.url.searchParams.has('reduceOnly')).toBe(false)
    await expect(v.execute!(action({ positionSide: 'LONG', side: 'BUY' }))).rejects.toThrow(/Margin only reduces/)
    await expect(v.execute!(action({ positionSide: 'SHORT', side: 'SELL' }))).rejects.toThrow(/Margin only reduces/)
  })

  it('sets a stop through the Algo service: STOP_MARKET, mark price, closePosition, replacing the old stop first', async () => {
    const { venue: v, http } = venue()
    const result = await v.execute!(action({ kind: 'stop', stopPrice: '59800.0', quantity: '0.2500', cancel: [{ orderId: 3000000123, kind: 'stop', stopPrice: '59500.0', quantity: '0.2500' }] }))
    const [cancel, placed] = http.calls.filter((c) => c.method !== 'GET')
    expect(cancel!.method).toBe('DELETE')
    expect(cancel!.url.pathname).toBe('/fapi/v1/algoOrder')
    expect(cancel!.url.searchParams.get('algoId')).toBe('3000000123')
    expect(placed!.url.pathname).toBe('/fapi/v1/algoOrder')
    expect(params(placed!.url)).toEqual({ algoType: 'CONDITIONAL', symbol: 'BTCUSDT', side: 'SELL', type: 'STOP_MARKET', triggerPrice: '59800.0', workingType: 'MARK_PRICE', closePosition: 'true', priceProtect: 'true', newOrderRespType: 'RESULT' })
    // A conditional order on futures has an algo id and an algo status instead.
    expect(result).toEqual({ kind: 'set', what: 'stop', stopPrice: 59_800, quantity: '0.2500', symbol: 'BTC', venueLabel: 'Binance TESTNET', orderId: 3000000200, status: 'NEW' })
    await v.execute!(action({ kind: 'takeProfit', stopPrice: '64000.0', quantity: '0.2500' }))
    expect(http.calls.filter((c) => c.method === 'POST').at(-1)!.url.searchParams.get('type')).toBe('TAKE_PROFIT_MARKET')
  })
})

describe('planner on futures', () => {
  it('close half keeps the stop; close all and a new stop take the old ones with them', async () => {
    const { venue: v } = venue()
    const [btc] = (await v.snapshot()).positions
    const base = { position: btc!, capUsd: 50_000, deviceId: 'd', id: 'p', now: NOW, source: 'voice', heard: null }
    const half = planFor({ ...base, intent: { kind: 'close', fraction: 0.5 } })
    if (half.kind !== 'plan') throw new Error(half.kind)
    expect(half.plan.view.question).toBe('Close 0.125 BTC long on TESTNET?')
    expect(half.plan.action).toMatchObject({ quantity: '0.1250', side: 'SELL', positionSide: 'BOTH', cancel: [], restore: [] })
    // closePosition: the stop closes whatever is left, so the rest stays covered without a new order.
    expect(half.plan.view.note).toBe('0.125 BTC left · stop 59,500 covers it')
    const all = planFor({ ...base, intent: { kind: 'close', fraction: 1 } })
    if (all.kind !== 'plan') throw new Error(all.kind)
    expect(all.plan.action.cancel.map((o) => o.orderId)).toEqual([3000000123, 3000000124])
    expect(all.plan.view.note).toBe('Cancels your stop at 59,500 and take profit at 64,000 first')
    const stop = planFor({ ...base, intent: { kind: 'stop', price: 60_000 } })
    if (stop.kind !== 'plan') throw new Error(stop.kind)
    expect(stop.plan.action).toMatchObject({ kind: 'stop', stopPrice: '60000.0', cancel: [{ orderId: 3000000123, kind: 'stop', stopPrice: '59500.0' }] })
    expect(stop.plan.view.note).toBe('Replaces your stop at 59,500')
    expect(planFor({ ...base, intent: { kind: 'stop', price: 59_000 } })).toMatchObject({ kind: 'ask', message: expect.stringMatching(/past your liquidation at 59,100/) })
  })
})

describe('futures put-back', () => {
  it('a full close that fails sets the lifted closePosition stop and take profit again', async () => {
    const { venue: v, http } = venue({ 'POST /fapi/v1/order': () => ({ status: 400, body: { code: -2022, msg: 'ReduceOnly Order is rejected.' } }) })
    const cancel = [
      { orderId: 3000000123, kind: 'stop' as const, stopPrice: '59500.0', quantity: '0.2500' },
      { orderId: 3000000124, kind: 'takeProfit' as const, stopPrice: '64000.0', quantity: '0.2500' },
    ]
    await expect(v.execute!(action({ quantity: '0.2500', cancel }))).rejects.toThrow('Your stop at 59,500 and take profit at 64,000 are back. Binance testnet said: ReduceOnly Order is rejected.')
    const again = http.calls.filter((c) => c.method === 'POST' && c.url.pathname === '/fapi/v1/algoOrder').map((c) => params(c.url))
    expect(again).toEqual([
      expect.objectContaining({ type: 'STOP_MARKET', triggerPrice: '59500.0', closePosition: 'true', side: 'SELL' }),
      expect.objectContaining({ type: 'TAKE_PROFIT_MARKET', triggerPrice: '64000.0', closePosition: 'true', side: 'SELL' }),
    ])
  })
})

