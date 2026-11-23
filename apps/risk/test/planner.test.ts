import { describe, expect, it } from 'vitest'
import { CONFIRM_MS, MAX_LEVEL_DISTANCE, planFor, recheck, type PlanInput } from '../server/planner'
import type { VenuePosition } from '../server/venues'

const NOW = 1_000_000

function spotBtc(over: Partial<VenuePosition> = {}): VenuePosition {
  return {
    id: 'binance:BTCUSDT', venue: 'binance', venueLabel: 'Binance TESTNET', badge: 'TESTNET', writable: true, symbol: 'BTC', quote: 'USDT', side: 'long',
    size: 0.5, sizeText: '0.5', entryPrice: 59_200, markPrice: 60_000, pnl: 400, pnlPct: 0.0135, leverage: null, marginMode: 'spot', marginUsed: null,
    risk: { kind: 'stop', price: 57_000, distance: 0.05 }, stopPrice: 57_000, takeProfitPrice: null, chart: null,
    trading: { pair: 'BTCUSDT', step: '0.00001000', minQty: 0.00001, minNotional: 5, tick: '0.01000000', free: 0.4, protective: [{ orderId: 4242, kind: 'stop', stopPrice: 57_000, quantity: 0.1 }], locksUnits: true, positionSide: null },
    ...over,
  }
}

const input = (over: Partial<PlanInput>): PlanInput => ({ intent: { kind: 'close', fraction: 0.5 }, position: spotBtc(), capUsd: 50_000, deviceId: 'd1', id: 'p1', now: NOW, source: 'voice', heard: 'close half', ...over })

describe('planner: plain words, reduce-only, caps', () => {
  it('close half: market sell of half, rounded to the step, said in plain words', () => {
    const out = planFor(input({}))
    expect(out.kind).toBe('plan')
    if (out.kind !== 'plan') return
    expect(out.plan.view).toMatchObject({ question: 'Close 0.25 BTC long on TESTNET?', detail: 'Market sell · reduce-only · ~15,000 USDT', note: '0.25 BTC left · stop 57,000 covers 0.1', expiresAt: NOW + CONFIRM_MS })
    expect(out.plan.action).toEqual({ kind: 'market', pair: 'BTCUSDT', symbol: 'BTC', quote: 'USDT', side: 'SELL', quantity: '0.25000', stopPrice: null, cancel: [], restore: [], positionSide: null, reduceOnly: true, clientOrderId: 'margin-p1' })
  })

  it('close all cancels the stop first, because the stop locks units', () => {
    const out = planFor(input({ intent: { kind: 'close', fraction: 1 } }))
    if (out.kind !== 'plan') throw new Error(out.kind)
    expect(out.plan.action.quantity).toBe('0.50000')
    expect(out.plan.action.cancel).toEqual([{ orderId: 4242, kind: 'stop', stopPrice: '57000.00', quantity: '0.10000' }])
    expect(out.plan.action.restore).toEqual([])
    expect(out.plan.view.note).toBe('Cancels your stop at 57,000 first')
  })

  it('stop and take profit: right side of the price, replace what was there', () => {
    const stop = planFor(input({ intent: { kind: 'stop', price: 58_500 } }))
    if (stop.kind !== 'plan') throw new Error(stop.kind)
    expect(stop.plan.view.question).toBe('Stop at 58,500 for 0.5 BTC on TESTNET?')
    expect(stop.plan.view.detail).toBe('Stop-market sell · reduce-only · 2.5% below')
    expect(stop.plan.view.note).toBe('Replaces your stop at 57,000')
    expect(stop.plan.action).toMatchObject({ kind: 'stop', side: 'SELL', quantity: '0.50000', stopPrice: '58500.00', cancel: [{ orderId: 4242 }] })
    // Spot: the stop holds 0.1 BTC, so the take profit takes the 0.4 that is free and the stop stays.
    const tp = planFor(input({ intent: { kind: 'takeProfit', price: 64_000 } }))
    if (tp.kind !== 'plan') throw new Error(tp.kind)
    expect(tp.plan.view.question).toBe('Take profit at 64,000 for 0.4 BTC on TESTNET?')
    expect(tp.plan.view.note).toBe('Your stop keeps the other 0.1 BTC')
    expect(tp.plan.action).toMatchObject({ kind: 'takeProfit', quantity: '0.40000', cancel: [] })
    expect(planFor(input({ intent: { kind: 'stop', price: 61_000 } }))).toMatchObject({ kind: 'ask', message: expect.stringMatching(/goes below the price/) })
    expect(planFor(input({ intent: { kind: 'takeProfit', price: 59_000 } }))).toMatchObject({ kind: 'ask', message: expect.stringMatching(/goes above the price/) })
  })

  it('a short closes with a BUY and its stop sits above; a stop past liquidation is refused', () => {
    const short = spotBtc({ id: 'demo:ETH', venue: 'demo', badge: 'DEMO', side: 'short', symbol: 'ETH', size: 4, markPrice: 1_700, risk: { kind: 'liq', price: 1_850, distance: 0.088 }, trading: { pair: 'ETHUSDT', step: '0.001', minQty: 0.001, minNotional: 5, tick: '0.1', free: 4, protective: [], locksUnits: false, positionSide: 'BOTH' } })
    const close = planFor(input({ position: short }))
    if (close.kind !== 'plan') throw new Error(close.kind)
    expect(close.plan.action.side).toBe('BUY')
    expect(close.plan.view.question).toBe('Close 2 ETH short on DEMO?')
    expect(planFor(input({ position: short, intent: { kind: 'stop', price: 1_900 } }))).toMatchObject({ kind: 'ask', message: expect.stringMatching(/past your liquidation at 1,850/) })
    expect(planFor(input({ position: short, intent: { kind: 'stop', price: 1_800 } })).kind).toBe('plan')
  })

  it('refuses read-only venues, orders over the cap and orders under the minimum', () => {
    expect(planFor(input({ position: spotBtc({ writable: false, venueLabel: 'Hyperliquid', trading: null }) }))).toEqual({ kind: 'refused', message: 'Hyperliquid is read-only in Margin. Act in its own app.' })
    expect(planFor(input({ capUsd: 10_000 }))).toMatchObject({ kind: 'refused', message: '15,000 USDT is over your cap of 10,000. Change the cap on the phone page.' })
    expect(planFor(input({ position: spotBtc({ size: 0.00004 }) }))).toMatchObject({ kind: 'refused', message: expect.stringMatching(/Too small/) })
    expect(planFor(input({ intent: { kind: 'cancel' } }))).toEqual({ kind: 'cancelled' })
  })

  it('rechecks before sending: smaller position or over the cap means nothing is sent', () => {
    const out = planFor(input({}))
    if (out.kind !== 'plan') throw new Error(out.kind)
    expect(recheck(out.plan, spotBtc(), 50_000)).toBeNull()
    expect(recheck(out.plan, spotBtc({ size: 0.1, sizeText: '0.1' }), 50_000)).toMatch(/smaller than this order/)
    expect(recheck(out.plan, undefined, 50_000)).toMatch(/gone/)
    expect(recheck(out.plan, spotBtc({ markPrice: 90_000 }), 20_000)).toMatch(/Over your cap/)
  })
})

/** A spot holding of 0.5 BTC whose open orders hold `locked` of it. */
function held(protective: ReadonlyArray<{ orderId: number; kind: 'stop' | 'takeProfit'; stopPrice: number; quantity: number }>, free: number): VenuePosition {
  const stop = protective.filter((o) => o.kind === 'stop').sort((a, b) => b.stopPrice - a.stopPrice)[0]
  return spotBtc({
    risk: stop ? { kind: 'stop', price: stop.stopPrice, distance: (60_000 - stop.stopPrice) / 60_000 } : { kind: 'none', price: null, distance: null },
    stopPrice: stop?.stopPrice ?? null,
    trading: { ...spotBtc().trading!, free, protective },
  })
}

const STOP_ALL = { orderId: 4242, kind: 'stop' as const, stopPrice: 57_000, quantity: 0.5 }
const plan = (out: ReturnType<typeof planFor>) => {
  if (out.kind !== 'plan') throw new Error(`${out.kind}: ${'message' in out ? out.message : ''}`)
  return out.plan
}

describe('planner: what stays open stays protected (spot)', () => {
  it('close half with a stop on every coin: lift it, sell half, set it again on the rest', () => {
    const p = plan(planFor(input({ position: held([STOP_ALL], 0) })))
    expect(p.action).toMatchObject({ kind: 'market', quantity: '0.25000', cancel: [{ orderId: 4242, kind: 'stop', stopPrice: '57000.00', quantity: '0.50000' }], restore: [{ kind: 'stop', stopPrice: '57000.00', quantity: '0.25000' }] })
    expect(p.view.note).toBe('0.25 BTC left · stop 57,000 covers it')
  })

  it('close a quarter and close 75%: the stop always moves to exactly what is left', () => {
    const quarter = plan(planFor(input({ position: held([STOP_ALL], 0), intent: { kind: 'close', fraction: 0.25 } })))
    expect(quarter.action.quantity).toBe('0.12500')
    expect(quarter.action.restore).toEqual([{ kind: 'stop', stopPrice: '57000.00', quantity: '0.37500' }])
    const most = plan(planFor(input({ position: held([STOP_ALL], 0), intent: { kind: 'close', fraction: 0.75 } })))
    expect(most.action.quantity).toBe('0.37500')
    expect(most.action.restore).toEqual([{ kind: 'stop', stopPrice: '57000.00', quantity: '0.12500' }])
    expect(most.view.note).toBe('0.125 BTC left · stop 57,000 covers it')
  })

  it('a sale that fits in the free coins leaves the stop alone', () => {
    const p = plan(planFor(input({ position: held([{ ...STOP_ALL, quantity: 0.2 }], 0.3), intent: { kind: 'close', fraction: 0.5 } })))
    expect(p.action).toMatchObject({ cancel: [], restore: [] })
    expect(p.view.note).toBe('0.25 BTC left · stop 57,000 covers 0.2')
  })

  it('lifts the take profit before the stop, and the stop gets the coins first when both come back', () => {
    const both = [{ orderId: 1, kind: 'takeProfit' as const, stopPrice: 64_000, quantity: 0.1 }, { orderId: 2, kind: 'stop' as const, stopPrice: 57_000, quantity: 0.4 }]
    // Selling 0.125 needs 0.125 coins: the take profit frees 0.1, the stop the rest.
    const small = plan(planFor(input({ position: held(both, 0), intent: { kind: 'close', fraction: 0.25 } })))
    expect(small.action.cancel.map((o) => o.orderId)).toEqual([1, 2])
    // 0.375 left: all of it goes back under the stop, so the take profit has no coins left.
    expect(small.action.restore).toEqual([{ kind: 'stop', stopPrice: '57000.00', quantity: '0.37500' }])
    expect(small.view.note).toBe('TP 64,000 ends · stop 57,000 covers the rest')
    // Only the take profit has to go: the stop is not touched.
    const tpOnly = plan(planFor(input({ position: held([{ orderId: 1, kind: 'takeProfit', stopPrice: 64_000, quantity: 0.2 }, { orderId: 2, kind: 'stop', stopPrice: 57_000, quantity: 0.2 }], 0.1), intent: { kind: 'close', fraction: 0.5 } })))
    expect(tpOnly.action.cancel.map((o) => o.orderId)).toEqual([1])
    expect(tpOnly.action.restore).toEqual([{ kind: 'takeProfit', stopPrice: '64000.00', quantity: '0.05000' }])
    expect(tpOnly.view.note).toBe('0.25 BTC left · stop 57,000 covers 0.2')
  })

  it('a rest under the exchange minimum cannot carry a stop, and the card says so', () => {
    const p = plan(planFor(input({ position: held([STOP_ALL], 0), intent: { kind: 'close', fraction: 0.9999 } })))
    expect(p.action.quantity).toBe('0.49995')
    expect(p.action.restore).toEqual([])
    expect(p.view.note).toBe('0.00005 BTC left · too small for a stop')
  })

  it('close all lifts every order and sets nothing again', () => {
    const p = plan(planFor(input({ position: held([STOP_ALL], 0), intent: { kind: 'close', fraction: 1 } })))
    expect(p.action).toMatchObject({ quantity: '0.50000', restore: [] })
    expect(p.action.cancel.map((o) => o.orderId)).toEqual([4242])
    expect(p.view.note).toBe('Cancels your stop at 57,000 first')
  })

  it('a take profit never lifts a stop; a stop may lift a take profit', () => {
    expect(planFor(input({ position: held([STOP_ALL], 0), intent: { kind: 'takeProfit', price: 64_000 } }))).toEqual({ kind: 'refused', message: 'Your stop holds the BTC. Margin will not lift a stop for a take profit.' })
    const stop = plan(planFor(input({ position: held([{ orderId: 7, kind: 'takeProfit', stopPrice: 64_000, quantity: 0.5 }], 0), intent: { kind: 'stop', price: 58_000 } })))
    expect(stop.action).toMatchObject({ kind: 'stop', quantity: '0.50000', cancel: [{ orderId: 7, kind: 'takeProfit' }] })
    expect(stop.view.note).toBe('Replaces your take profit at 64,000')
    // A new take profit replaces the old one and uses its coins.
    const tp = plan(planFor(input({ position: held([{ orderId: 7, kind: 'takeProfit', stopPrice: 64_000, quantity: 0.5 }], 0), intent: { kind: 'takeProfit', price: 65_000 } })))
    expect(tp.action).toMatchObject({ quantity: '0.50000', cancel: [{ orderId: 7 }] })
  })

  it('coins held by an order Margin does not know are never sold out from under it', () => {
    // 0.5 held: 0.1 free, 0.1 under the stop, 0.3 under somebody else's limit order.
    const p = held([{ ...STOP_ALL, quantity: 0.1 }], 0.1)
    expect(planFor(input({ position: p, intent: { kind: 'close', fraction: 1 } }))).toMatchObject({ kind: 'refused', message: expect.stringMatching(/held by another open order/) })
    expect(planFor(input({ position: p, intent: { kind: 'close', fraction: 0.5 } }))).toMatchObject({ kind: 'refused' })
    const stop = plan(planFor(input({ position: p, intent: { kind: 'stop', price: 58_000 } })))
    expect(stop.action.quantity).toBe('0.20000')
    expect(stop.view.note).toBe('Covers 0.2 of 0.5: other orders hold the rest')
  })

  it('refuses to send when the orders it would lift changed after the card', () => {
    const p = plan(planFor(input({ position: held([STOP_ALL], 0) })))
    expect(recheck(p, held([STOP_ALL], 0), 50_000)).toBeNull()
    expect(recheck(p, held([{ ...STOP_ALL, orderId: 9999 }], 0), 50_000)).toBe('Your stop or take profit changed since the card. Nothing was sent.')
  })
})


describe('planner: a spoken level an order of magnitude off is asked again, never a card', () => {
  // ETH near 1,740 on spot: a stop at 1,650 holds 0.3, the other 0.2 is free.
  const eth = (): VenuePosition =>
    spotBtc({
      id: 'binance:ETHUSDT', symbol: 'ETH', size: 0.5, sizeText: '0.5', entryPrice: 1_725, markPrice: 1_740, pnl: 7.5,
      risk: { kind: 'stop', price: 1_650, distance: 90 / 1_740 }, stopPrice: 1_650,
      trading: { ...spotBtc().trading!, pair: 'ETHUSDT', step: '0.00010000', minQty: 0.0001, free: 0.2, protective: [{ orderId: 7, kind: 'stop', stopPrice: 1_650, quantity: 0.3 }] },
    })
  const at = (kind: 'stop' | 'takeProfit', price: number) => planFor(input({ intent: { kind, price }, position: eth(), heard: `${kind} at ${price}` }))

  it('"stop at 166" with ETH near 1,740 asks again and makes no plan; "stop at 1660" makes the card', () => {
    expect(at('stop', 166)).toEqual({ kind: 'ask', message: 'Heard 166, far from the price (1,740). Say it again?' })
    expect(plan(at('stop', 1_660)).view.question).toBe('Stop at 1,660 for 0.5 ETH on TESTNET?')
  })

  it('the limit is 50 % from the price, below and above', () => {
    expect(MAX_LEVEL_DISTANCE).toBe(0.5)
    expect(at('stop', 1_740 * 0.51).kind).toBe('plan')
    expect(at('stop', 1_740 * 0.49).kind).toBe('ask')
    expect(at('takeProfit', 1_740 * 1.49).kind).toBe('plan')
    expect(at('takeProfit', 1_740 * 1.51)).toMatchObject({ kind: 'ask', message: expect.stringMatching(/^Heard 2,627\.4, far from the price/) })
  })
})
