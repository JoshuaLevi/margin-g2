import { describe, expect, it } from 'vitest'
import { createBinanceClient } from '../server/binance/client'
import { SPOT_TESTNET_REST } from '../server/binance/guard'
import { candlesFromKlines, floorToStep, roundToTick, stepDecimals } from '../server/binance/numbers'
import { averageEntry, createSpotVenue, parseRules } from '../server/binance/spot'
import type { PlanAction } from '../server/venues'
import { exchangeInfo, klines, NOW, spotRoutes } from './fixtures'
import { fakeHttp, type Route } from './fake-http'

const KEYS = { apiKey: 'test-api-key-1234567890', apiSecret: 'test-api-secret-0987654321' }

function venue(overrides: Record<string, Route> = {}) {
  const http = fakeHttp(spotRoutes(overrides))
  const client = createBinanceClient({ keys: KEYS, base: SPOT_TESTNET_REST, timePath: '/api/v3/time', fetch: http.fetch, now: () => NOW })
  return { venue: createSpotVenue({ client, symbols: ['BTCUSDT', 'ETHUSDT'], now: () => NOW }), http }
}

const action = (over: Partial<PlanAction>): PlanAction => ({ kind: 'market', pair: 'BTCUSDT', symbol: 'BTC', quote: 'USDT', side: 'SELL', quantity: '0.25000', stopPrice: null, cancel: [], restore: [], positionSide: null, reduceOnly: true, clientOrderId: 'margin-p1', ...over })

describe('exchange rules and rounding', () => {
  it('reads LOT_SIZE, PRICE_FILTER and NOTIONAL', () => {
    const btc = parseRules(exchangeInfo).get('BTCUSDT')!
    expect(btc).toMatchObject({ base: 'BTC', quote: 'USDT', step: '0.00001000', minQty: 0.00001, tick: '0.01000000', minNotional: 5 })
  })

  it('rounds quantities down to the step and prices to the tick', () => {
    expect(stepDecimals('0.00001000')).toBe(5)
    expect(stepDecimals('1.00000000')).toBe(0)
    expect(floorToStep(0.123456789, '0.00001000')).toBe('0.12345')
    expect(floorToStep(0.3, '0.00001000')).toBe('0.30000')
    expect(floorToStep(0.5 * 0.5, '0.00010000')).toBe('0.2500')
    expect(floorToStep(7, '1.00000000')).toBe('7')
    expect(roundToTick(58_500.456, '0.01000000')).toBe('58500.46')
    expect(roundToTick(58_500.456, '0.1')).toBe('58500.5')
  })

  it('averages the entry from trades, and gives up when trades do not explain the holding', () => {
    const trades = [
      { price: '58000', qty: '0.3', commission: '0', commissionAsset: 'BTC', isBuyer: true, time: 1 },
      { price: '61000', qty: '0.2', commission: '0', commissionAsset: 'BTC', isBuyer: true, time: 2 },
      { price: '62000', qty: '0.1', commission: '0', commissionAsset: 'USDT', isBuyer: false, time: 3 },
    ]
    expect(averageEntry(trades.slice(0, 2), 'BTC', 0.5)).toBeCloseTo(59_200)
    expect(averageEntry(trades, 'BTC', 0.4)).toBeCloseTo(59_200)
    expect(averageEntry(trades, 'BTC', 1.4)).toBeNull()
    expect(averageEntry([], 'BTC', 1)).toBeNull()
  })

  it('takes the 20 newest closed candles with open, high, low and close, keyed on the newest one', () => {
    const rows = klines(100)
    const a = candlesFromKlines(rows, NOW, 'b')!
    expect(a.candles).toHaveLength(20)
    expect(a.candles.at(-1)).toEqual({ open: 395, high: 410, low: 390, close: 400 })
    expect(candlesFromKlines(rows, NOW + 1_000, 'b')!.key).toBe(a.key)
    // A candle that is still open is left out; once it closes, the key moves on.
    const open = [NOW, '1', '1', '1', '1', '1', NOW + 59_999]
    expect(candlesFromKlines([...rows, open], NOW + 1_000, 'b')!.key).toBe(a.key)
    expect(candlesFromKlines([...rows, open], NOW + 61_000, 'b')!.key).not.toBe(a.key)
    expect(candlesFromKlines([[1, 'x', '1', '1', '1', '1', 2], [3, '1', '1', '1', '1', '1', 4]], NOW, 'b')).toBeNull()
  })
})

describe('spot venue snapshot', () => {
  it('turns balances, prices, stops and trades into long positions', async () => {
    const { venue: v } = venue()
    const snap = await v.snapshot()
    expect(snap.status).toMatchObject({ venue: 'binance', ok: true, label: 'Binance spot TESTNET' })
    const [btc, eth] = snap.positions
    expect(btc).toMatchObject({ id: 'binance:BTCUSDT', symbol: 'BTC', side: 'long', size: 0.5, markPrice: 60_000, badge: 'TESTNET', writable: true, marginMode: 'spot', leverage: null })
    expect(btc!.entryPrice).toBeCloseTo(59_200)
    expect(btc!.pnl).toBeCloseTo(400)
    // The stop holds 0.1 of the 0.5 BTC: 300 USDT between the price and the stop for those coins.
    expect(btc!.risk).toEqual({ kind: 'stop', price: 57_000, distance: 0.05, quantity: 0.1, amount: 300 })
    expect(btc!.fills).toEqual([
      { time: NOW - 300_000, side: 'buy', qty: 0.3, price: 58_000, quoteFee: 0, baseFee: 0 },
      { time: NOW - 200_000, side: 'buy', qty: 0.2, price: 61_000, quoteFee: 0, baseFee: 0 },
    ])
    expect(btc!.trading).toMatchObject({ pair: 'BTCUSDT', free: 0.4, locksUnits: true, protective: [{ orderId: 4242, kind: 'stop', stopPrice: 57_000, quantity: 0.1 }] })
    expect(btc).toMatchObject({ stopPrice: 57_000, takeProfitPrice: null })
    expect(btc!.chart?.candles).toHaveLength(20)
    expect(eth).toMatchObject({ id: 'binance:ETHUSDT', size: 2, entryPrice: null, pnl: null, risk: { kind: 'none' } })
  })

  it('reports a failure in plain words instead of throwing', async () => {
    const { venue: v } = venue({ 'GET testnet.binance.vision/api/v3/account': () => ({ status: 401, body: { code: -2015, msg: 'Invalid API-key, IP, or permissions for action.' } }) })
    const snap = await v.snapshot()
    expect(snap.positions).toEqual([])
    expect(snap.status).toMatchObject({ ok: false, message: expect.stringMatching(/refused the API key/) })
  })
})

describe('spot venue orders', () => {
  it('sells at market with a FULL answer and averages the fills', async () => {
    const { venue: v, http } = venue()
    const result = await v.execute!(action({ cancel: [{ orderId: 4242, kind: 'stop', stopPrice: '57000.00', quantity: '0.10000' }] }))
    const [cancel, order] = http.calls.filter((c) => c.method !== 'GET')
    expect(cancel!.method).toBe('DELETE')
    expect(cancel!.url.searchParams.get('orderId')).toBe('4242')
    expect(Object.fromEntries([...order!.url.searchParams].filter(([k]) => !['timestamp', 'signature', 'recvWindow'].includes(k)))).toEqual({ symbol: 'BTCUSDT', side: 'SELL', type: 'MARKET', quantity: '0.25000', newClientOrderId: 'margin-p1', newOrderRespType: 'FULL' })
    // The order id and status from Binance's answer, so the lens can show what allOrders will list.
    expect(result).toMatchObject({ kind: 'filled', side: 'SELL', quantity: '0.25000', symbol: 'BTC', orderId: 9001, status: 'FILLED' })
    if (result.kind === 'filled') expect(result.avgPrice).toBeCloseTo(59_999.5)
  })

  it('places a STOP_LOSS or TAKE_PROFIT sell with the stop price', async () => {
    const { venue: v, http } = venue()
    const result = await v.execute!(action({ kind: 'stop', quantity: '0.50000', stopPrice: '58500.00' }))
    const order = http.calls.find((c) => c.method === 'POST')!
    expect(order.url.searchParams.get('type')).toBe('STOP_LOSS')
    expect(order.url.searchParams.get('stopPrice')).toBe('58500.00')
    expect(result).toEqual({ kind: 'set', what: 'stop', stopPrice: 58_500, quantity: '0.50000', symbol: 'BTC', venueLabel: 'Binance spot TESTNET', orderId: 9002, status: 'NEW' })
    await v.execute!(action({ kind: 'takeProfit', quantity: '0.50000', stopPrice: '64000.00' }))
    expect(http.calls.filter((c) => c.method === 'POST')[1]!.url.searchParams.get('type')).toBe('TAKE_PROFIT')
  })

  it('refuses a BUY on spot and symbols outside the list, before any request', async () => {
    const { venue: v, http } = venue()
    await expect(v.execute!(action({ side: 'BUY' }))).rejects.toThrow(/only sells what you hold/)
    await expect(v.execute!(action({ pair: 'DOGEUSDT' }))).rejects.toThrow(/not one of your Margin symbols/)
    expect(http.calls).toHaveLength(0)
  })

  it('treats an already-gone protective order as cancelled, and an unfilled market order as an error', async () => {
    const { venue: v } = venue({
      'DELETE testnet.binance.vision/api/v3/order': () => ({ status: 400, body: { code: -2011, msg: 'Unknown order sent.' } }),
      'POST testnet.binance.vision/api/v3/order': () => ({ status: 'EXPIRED', executedQty: '0.00000000', cummulativeQuoteQty: '0.00000000', fills: [] }),
    })
    await expect(v.execute!(action({ cancel: [{ orderId: 1, kind: 'stop', stopPrice: '57000.00', quantity: '0.10000' }] }))).rejects.toThrow(/no buyers/)
  })
})

describe('spot close half keeps the rest protected', () => {
  const lifted = { orderId: 4242, kind: 'stop' as const, stopPrice: '57000.00', quantity: '0.50000' }
  const writes = (calls: ReturnType<typeof venue>['http']['calls']) => calls.filter((c) => c.method !== 'GET').map((c) => [c.method, c.url.searchParams.get('type'), c.url.searchParams.get('quantity') ?? c.url.searchParams.get('orderId')].filter(Boolean).join(' '))

  it('lifts the stop, sells, then sets the stop again on exactly what is left', async () => {
    const { venue: v, http } = venue()
    const result = await v.execute!(action({ cancel: [lifted], restore: [{ kind: 'stop', stopPrice: '57000.00', quantity: '0.25000' }] }))
    expect(writes(http.calls)).toEqual(['DELETE 4242', 'POST MARKET 0.25000', 'POST STOP_LOSS 0.25000'])
    const again = http.calls.filter((c) => c.method === 'POST')[1]!
    expect(Object.fromEntries([...again.url.searchParams].filter(([k]) => !['timestamp', 'signature', 'recvWindow'].includes(k)))).toEqual({ symbol: 'BTCUSDT', side: 'SELL', type: 'STOP_LOSS', quantity: '0.25000', stopPrice: '57000.00', newOrderRespType: 'RESULT' })
    expect(result).toMatchObject({ kind: 'filled', protection: [{ kind: 'stop', stopPrice: 57_000, quantity: '0.25000', ok: true, orderId: 9002, status: 'NEW' }] })
  })

  it('a sale that fails puts the lifted stop back at its full size and says so', async () => {
    const { venue: v, http } = venue({
      'POST testnet.binance.vision/api/v3/order': (c) => (c.url.searchParams.get('type') === 'MARKET' ? { status: 400, body: { code: -2010, msg: 'Account has insufficient balance for requested action.' } } : { orderId: 9100, status: 'NEW' }),
    })
    await expect(v.execute!(action({ cancel: [lifted], restore: [{ kind: 'stop', stopPrice: '57000.00', quantity: '0.25000' }] }))).rejects.toThrow('Your stop at 57,000 is back. Binance testnet said: Account has insufficient balance for requested action.')
    expect(writes(http.calls)).toEqual(['DELETE 4242', 'POST MARKET 0.25000', 'POST STOP_LOSS 0.50000'])
  })

  it('when even the put-back fails, the error tells the wearer to set the stop again', async () => {
    const { venue: v } = venue({ 'POST testnet.binance.vision/api/v3/order': () => ({ status: 400, body: { code: -2010, msg: 'Stop price would trigger immediately.' } }) })
    await expect(v.execute!(action({ cancel: [lifted] }))).rejects.toThrow('Your stop at 57,000 could not be set again: set it again now. Binance testnet said: Stop price would trigger immediately.')
  })

  it('a stop that cannot be set again after a fill still reports the fill, with the stop marked as not set', async () => {
    const { venue: v } = venue({
      'POST testnet.binance.vision/api/v3/order': (c) => (c.url.searchParams.get('type') === 'MARKET' ? spotRoutes()['POST testnet.binance.vision/api/v3/order']!(c) : { status: 400, body: { code: -2010, msg: 'Stop price would trigger immediately.' } }),
    })
    const result = await v.execute!(action({ cancel: [lifted], restore: [{ kind: 'stop', stopPrice: '57000.00', quantity: '0.25000' }] }))
    expect(result).toMatchObject({ kind: 'filled', quantity: '0.25000', protection: [{ kind: 'stop', stopPrice: 57_000, ok: false }] })
  })

  it('a stop that cannot be placed puts back the take profit it replaced', async () => {
    const { venue: v, http } = venue({ 'POST testnet.binance.vision/api/v3/order': (c) => (c.url.searchParams.get('type') === 'STOP_LOSS' ? { status: 400, body: { code: -2010, msg: 'Stop price would trigger immediately.' } } : { orderId: 9101, status: 'NEW' }) })
    await expect(v.execute!(action({ kind: 'stop', quantity: '0.50000', stopPrice: '61000.00', cancel: [{ orderId: 77, kind: 'takeProfit', stopPrice: '64000.00', quantity: '0.50000' }] }))).rejects.toThrow(/Your take profit at 64,000 is back/)
    expect(writes(http.calls)).toEqual(['DELETE 77', 'POST STOP_LOSS 0.50000', 'POST TAKE_PROFIT 0.50000'])
  })
})

describe('a lost answer is looked up, not guessed', () => {
  const lifted = { orderId: 4242, kind: 'stop' as const, stopPrice: '57000.00', quantity: '0.50000' }
  const restore = [{ kind: 'stop' as const, stopPrice: '57000.00', quantity: '0.25000' }]
  const lostSale = (lookup: Route) => ({
    'POST testnet.binance.vision/api/v3/order': ((c) => {
      if (c.url.searchParams.get('type') === 'MARKET') throw Object.assign(new Error('aborted'), { name: 'AbortError' })
      return { orderId: 9200, status: 'NEW' }
    }) as Route,
    'GET testnet.binance.vision/api/v3/order': lookup,
  })

  it('finds a sale by its client order id when the answer was lost, and still sets the stop on the rest', async () => {
    const { venue: v, http } = venue(lostSale((c) => ({ symbol: 'BTCUSDT', orderId: 9001, orderListId: -1, clientOrderId: c.url.searchParams.get('origClientOrderId'), price: '0.00000000', origQty: '0.25000000', executedQty: '0.25000000', cummulativeQuoteQty: '15000.00000000', status: 'FILLED', timeInForce: 'GTC', type: 'MARKET', side: 'SELL', stopPrice: '0.00000000', icebergQty: '0.00000000', time: NOW, updateTime: NOW, isWorking: true, workingTime: NOW, origQuoteOrderQty: '0.00000000', selfTradePreventionMode: 'EXPIRE_MAKER' })))
    const result = await v.execute!(action({ cancel: [lifted], restore }))
    expect(http.calls.find((c) => c.method === 'GET' && c.url.pathname === '/api/v3/order')!.url.searchParams.get('origClientOrderId')).toBe('margin-p1')
    expect(result).toMatchObject({ kind: 'filled', quantity: '0.25000000', avgPrice: 60_000, orderId: 9001, status: 'FILLED', protection: [{ kind: 'stop', ok: true }] })
  })

  it('an order Binance never got is reported as not sold, and the stop goes back', async () => {
    const { venue: v } = venue(lostSale(() => ({ status: 400, body: { code: -2013, msg: 'Order does not exist.' } })))
    await expect(v.execute!(action({ cancel: [lifted], restore }))).rejects.toThrow('Your stop at 57,000 is back. Binance testnet did not answer and has no such order: nothing was sold.')
  })

  it('when even the lookup gets no answer, it says the sale may have gone through and keeps the no-answer mark', async () => {
    const { venue: v } = venue(lostSale(() => {
      throw Object.assign(new Error('aborted'), { name: 'AbortError' })
    }))
    const error = await v.execute!(action({ cancel: [lifted], restore })).catch((e: unknown) => e as { message: string; noAnswer: boolean })
    expect(error).toMatchObject({ noAnswer: true, message: expect.stringMatching(/the sale may have gone through/) })
  })
})

