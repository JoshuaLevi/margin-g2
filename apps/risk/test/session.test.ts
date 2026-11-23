// A meaningful session on spot: P&L since the session started (with what you sold), the cost basis
// from your own fills, and what your stop covers and costs, against the spot testnet's shapes.
import { describe, expect, it } from 'vitest'
import { memoryStore } from '@headsup/server/store'
import { createApp } from '../server/app'
import { sessionPnl, type Baseline } from '../server/session'
import type { Fill } from '../server/venues'
import type { ExecResult, Interpretation, PositionsResponse } from '../shared/types'
import { fakeHttp, type Route } from './fake-http'
import { NOW, spotRoutes } from './fixtures'

const base: Baseline = { mark: 60_000, size: 0.5, at: NOW }
const fill = (over: Partial<Fill>): Fill => ({ time: NOW + 1_000, side: 'sell', qty: 0.25, price: 60_500, quoteFee: 0, baseFee: 0, ...over })

describe('session P&L', () => {
  it('without fills it is the price move on what you hold', () => {
    expect(sessionPnl(base, [], 0.5, 60_500)).toEqual({ pnl: 250, pct: 250 / 30_000 })
  })

  it('selling half keeps what it earned: the same price gives the same session P&L', () => {
    expect(sessionPnl(base, [fill({})], 0.25, 60_500)!.pnl).toBeCloseTo(250)
    // After the sale only the rest moves with the price.
    expect(sessionPnl(base, [fill({})], 0.25, 61_500)!.pnl).toBeCloseTo(500)
  })

  it('a buy in the session counts from its own price, and fees come off', () => {
    const bought = sessionPnl(base, [fill({ side: 'buy', qty: 0.1, price: 61_000, quoteFee: 2 })], 0.6, 61_000)!
    expect(bought.pnl).toBeCloseTo(0.5 * 1_000 - 2)
    expect(bought.pct).toBeCloseTo(498 / (30_000 + 6_100))
    // A fee paid in BTC shrinks the holding; that is explained, not a reset.
    expect(sessionPnl(base, [fill({ side: 'buy', qty: 0.1, price: 61_000, baseFee: 0.0001 })], 0.5999, 61_000)).not.toBeNull()
  })

  it('ignores fills from before the session, and starts again when the holding moved without fills', () => {
    expect(sessionPnl(base, [fill({ time: NOW - 1 })], 0.5, 60_000)).toEqual({ pnl: 0, pct: 0 })
    // A deposit, a transfer or the monthly testnet reset: not profit.
    expect(sessionPnl(base, [], 1.5, 60_000)).toBeNull()
  })
})

describe('a spot session on the real path', () => {
  const env = { BINANCE_TESTNET_API_KEY: 'test-api-key-1234567890', BINANCE_TESTNET_API_SECRET: 'test-api-secret-0987654321', BINANCE_MARKET: 'spot', RISK_MAX_ORDER_USD: '50000' }

  /** The spot testnet, with state: the price moves, a sale changes the balance and adds a myTrades row. */
  function exchange() {
    let clock = NOW
    const state = { price: 60_000, btcFree: 0.4, btcLocked: 0.1 }
    const trades: unknown[] = [
      { symbol: 'BTCUSDT', id: 1, orderId: 11, orderListId: -1, price: '58000.00000000', qty: '0.30000000', quoteQty: '17400.00000000', commission: '0.00000000', commissionAsset: 'BTC', time: NOW - 300_000, isBuyer: true, isMaker: false, isBestMatch: true },
      { symbol: 'BTCUSDT', id: 2, orderId: 12, orderListId: -1, price: '61000.00000000', qty: '0.20000000', quoteQty: '12200.00000000', commission: '0.00000000', commissionAsset: 'BTC', time: NOW - 200_000, isBuyer: true, isMaker: false, isBestMatch: true },
    ]
    const routes: Record<string, Route> = {
      'GET testnet.binance.vision/api/v3/ticker/price': () => [{ symbol: 'BTCUSDT', price: state.price.toFixed(8) }],
      'GET testnet.binance.vision/api/v3/account': () => ({ canTrade: true, balances: [{ asset: 'BTC', free: state.btcFree.toFixed(8), locked: state.btcLocked.toFixed(8) }, { asset: 'USDT', free: '10000.00000000', locked: '0.00000000' }] }),
      'GET testnet.binance.vision/api/v3/myTrades': (c) => (c.url.searchParams.get('symbol') === 'BTCUSDT' ? trades : []),
      'POST testnet.binance.vision/api/v3/order': (c) => {
        const qty = Number(c.url.searchParams.get('quantity'))
        state.btcFree -= qty
        trades.push({ symbol: 'BTCUSDT', id: trades.length + 1, orderId: 9001, orderListId: -1, price: state.price.toFixed(8), qty: qty.toFixed(8), quoteQty: (qty * state.price).toFixed(8), commission: '0.00000000', commissionAsset: 'USDT', time: clock, isBuyer: false, isMaker: false, isBestMatch: true })
        return { symbol: 'BTCUSDT', orderId: 9001, clientOrderId: c.url.searchParams.get('newClientOrderId'), status: 'FILLED', executedQty: qty.toFixed(8), cummulativeQuoteQty: (qty * state.price).toFixed(8), fills: [{ price: state.price.toFixed(8), qty: qty.toFixed(8), commission: '0', commissionAsset: 'USDT', tradeId: trades.length }] }
      },
    }
    const http = fakeHttp(spotRoutes(routes))
    return { http, state, at: () => clock, advance: (ms: number) => (clock += ms) }
  }

  it('entry from your fills, session P&L that keeps a sale, and the stop in % and USDT', async () => {
    const x = exchange()
    const app = createApp({ store: memoryStore(), env, now: x.at, fetch: x.http.fetch, openrouter: null, newId: () => 'p1' })
    const { secret } = (await (await app.request('/api/devices', { method: 'POST' })).json()) as { secret: string }
    const headers = { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' }
    const btc = async () => ((await (await app.request('/api/me/positions', { headers })).json()) as PositionsResponse).positions.find((p) => p.id === 'binance:BTCUSDT')!
    await app.request('/api/me/session', { method: 'POST', headers, body: '{}' })

    const first = await btc()
    expect(first).toMatchObject({ pnlBasis: 'session', pnl: 0, entryPrice: 59_200, size: 0.5 })
    expect(first.entryPnl).toBeCloseTo(400)
    // The stop holds 0.1 BTC at 57,000: 300 USDT from 60,000 if it fired now.
    expect(first.risk).toMatchObject({ kind: 'stop', price: 57_000, distance: 0.05, quantity: 0.1, amount: 300 })

    x.advance(30_000)
    x.state.price = 60_500
    expect((await btc()).pnl).toBeCloseTo(250)

    const plan = (await (await app.request('/api/me/plan', { method: 'POST', headers, body: JSON.stringify({ positionId: 'binance:BTCUSDT', intent: { kind: 'close', fraction: 0.5 } }) })).json()) as Interpretation
    if (plan.kind !== 'plan') throw new Error(plan.kind)
    x.advance(1_000)
    const order = (await (await app.request('/api/me/orders', { method: 'POST', headers, body: JSON.stringify({ planId: plan.plan.id }) })).json()) as { result: ExecResult }
    expect(order.result).toMatchObject({ kind: 'filled', quantity: '0.25000000' })

    x.advance(4_000)
    const after = await btc()
    // Same price, half sold: the session keeps the 250 it made.
    expect(after.size).toBe(0.25)
    expect(after.pnl).toBeCloseTo(250)
    // The cost basis of what is left is still 59,200.
    expect(after.entryPrice).toBeCloseTo(59_200)
    expect(after.entryPnl).toBeCloseTo(325)
    expect(after.risk).toMatchObject({ quantity: 0.1, amount: 350 })

    // Coins that arrive without a fill (a deposit, a testnet reset) start the count again.
    x.state.btcFree += 1
    x.advance(4_000)
    expect(await btc()).toMatchObject({ pnl: 0, pnlBasis: 'session', entryPrice: null, entryPnl: null })
  })
})
