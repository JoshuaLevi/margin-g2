// The in-memory spot testnet behind DEMO answers like testnet.binance.vision, so DEMO walks the
// same code as the live spot path.
import { describe, expect, it } from 'vitest'
import { memoryStore } from '@headsup/server/store'
import { createDemoExchange, demoBtcPrice, DRIFT_S } from '../server/demo-exchange'
import { account, btcOrders, btcTrades, NOW } from './fixtures'

const keys = (o: unknown) => Object.keys(o as object).sort()

async function exchange() {
  const store = memoryStore()
  let clock = NOW
  const x = createDemoExchange(store, 'dev1', () => clock)
  const call = async (method: string, path: string) => {
    const r = await x.fetch(`https://testnet.binance.vision${path}`, { method, headers: {} })
    return { status: r.status, body: (await r.json()) as Record<string, unknown> & unknown[] }
  }
  return { call, advance: (ms: number) => (clock += ms) }
}

describe('DEMO in-memory spot testnet', () => {
  it('answers with the official fields Margin reads', async () => {
    const x = await exchange()
    const acct = (await x.call('GET', '/api/v3/account')).body
    expect(keys((acct.balances as unknown[])[0])).toEqual(keys(account.balances[0]))
    const order = ((await x.call('GET', '/api/v3/openOrders?symbol=BTCUSDT')).body as unknown[])[0]!
    for (const k of keys(btcOrders[0])) expect(keys(order)).toContain(k)
    const trade = ((await x.call('GET', '/api/v3/myTrades?symbol=BTCUSDT')).body as unknown[])[0]!
    for (const k of keys(btcTrades[0])) expect(keys(trade)).toContain(k)
  })

  it('refuses what Binance refuses: selling locked coins, a stop above the price, unknown orders', async () => {
    const x = await exchange()
    expect((await x.call('POST', '/api/v3/order?symbol=BTCUSDT&side=SELL&type=MARKET&quantity=0.1')).body).toEqual({ code: -2010, msg: 'Account has insufficient balance for requested action.' })
    expect((await x.call('DELETE', '/api/v3/order?symbol=BTCUSDT&orderId=1')).status).toBe(200)
    expect((await x.call('POST', '/api/v3/order?symbol=BTCUSDT&side=SELL&type=STOP_LOSS&quantity=0.1&stopPrice=70000')).body).toMatchObject({ code: -2010 })
    expect((await x.call('DELETE', '/api/v3/order?symbol=BTCUSDT&orderId=1')).body).toEqual({ code: -2011, msg: 'Unknown order sent.' })
    expect((await x.call('GET', '/api/v3/order?symbol=BTCUSDT&origClientOrderId=nope')).body).toEqual({ code: -2013, msg: 'Order does not exist.' })
    expect((await x.call('POST', '/api/v3/order?symbol=BTCUSDT&side=BUY&type=MARKET&quantity=0.1')).status).toBe(400)
    expect((await x.call('GET', '/api/v3/openOrders?symbol=DOGEUSDT')).body).toEqual({ code: -1121, msg: 'Invalid symbol.' })
  })

  it('holds a second pair, ETH, with no fills and no stop', async () => {
    const x = await exchange()
    const balances = (await x.call('GET', '/api/v3/account')).body.balances as Array<{ asset: string; free: string }>
    expect(balances.map((b) => b.asset)).toEqual(['BTC', 'ETH', 'USDT'])
    expect((await x.call('GET', '/api/v3/openOrders?symbol=ETHUSDT')).body).toEqual([])
    expect((await x.call('GET', '/api/v3/myTrades?symbol=ETHUSDT')).body).toEqual([])
    expect((await x.call('POST', '/api/v3/order?symbol=ETHUSDT&side=SELL&type=MARKET&quantity=0.6')).status).toBe(200)
    const after = (await x.call('GET', '/api/v3/account')).body.balances as Array<{ asset: string; free: string }>
    expect(after.find((b) => b.asset === 'ETH')!.free).toBe('0.60000000')
  })

  it('slides into the 2 % zone above the 60,000 stop and never reaches it', () => {
    const distance = (t: number) => (demoBtcPrice(t) - 60_000) / demoBtcPrice(t)
    expect(distance(0)).toBeGreaterThan(0.025)
    for (let t = DRIFT_S; t < 3_600; t += 1) {
      expect(distance(t)).toBeLessThan(0.02)
      expect(distance(t)).toBeGreaterThan(0.012)
    }
  })
})
