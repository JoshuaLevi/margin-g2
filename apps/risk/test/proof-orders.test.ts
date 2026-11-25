// npm run proof:orders: Binance's own order record beside the lens. It shows seven of Binance's
// fields as Binance returns them, and never a key, a signature, a client order id or a time.
import { describe, expect, it } from 'vitest'
import { createBinanceClient } from '../server/binance/client'
import { SPOT_TESTNET_REST } from '../server/binance/guard'
import { diff, pick, PROOF_FIELDS, runProof } from '../scripts/proof-orders'
import { fakeHttp } from './fake-http'
import { NOW } from './fixtures'

const KEYS = { apiKey: 'proofApiKey0000000000000000000000000000000', apiSecret: 'proofApiSecret111111111111111111111111111111' }

/** An allOrders row in Binance's full shape (developers.binance.com, spot "All orders"). */
const order = (orderId: number, type: string, status: string, executedQty: string, cummulativeQuoteQty: string) => ({
  symbol: 'ETHUSDT',
  orderId,
  orderListId: -1,
  clientOrderId: `margin-plan${orderId}`,
  price: '0.00000000',
  origQty: '0.00990000',
  executedQty,
  cummulativeQuoteQty,
  status,
  timeInForce: 'GTC',
  type,
  side: 'SELL',
  stopPrice: type === 'STOP_LOSS' ? '1660.00000000' : '0.00000000',
  icebergQty: '0.00000000',
  time: NOW - 60_000,
  updateTime: NOW,
  isWorking: true,
  workingTime: NOW - 60_000,
  origQuoteOrderQty: '0.00000000',
  selfTradePreventionMode: 'EXPIRE_MAKER',
})

describe('proof:orders', () => {
  it('keeps only the seven fields, with Binance names and values', () => {
    const row = pick(order(12051120, 'STOP_LOSS', 'NEW', '0.00000000', '0.00000000'))
    expect(row).toEqual({ orderId: 12051120, side: 'SELL', type: 'STOP_LOSS', origQty: '0.00990000', executedQty: '0.00000000', cummulativeQuoteQty: '0.00000000', status: 'NEW' })
    expect(Object.keys(row!)).toEqual([...PROOF_FIELDS])
    expect(pick({ code: -1121, msg: 'Invalid symbol.' })).toBeNull()
  })

  it('marks new orders with + and changed ones with ~ after the first listing', () => {
    const first = diff(new Map(), [pick(order(2, 'MARKET', 'FILLED', '0.00990000', '16.86000000'))!, pick(order(1, 'STOP_LOSS', 'NEW', '0', '0'))!], true)
    expect(first.lines.map((l) => `${l.mark}${l.row.orderId}`)).toEqual([' 1', ' 2'])
    const next = diff(first.seen, [pick(order(1, 'STOP_LOSS', 'CANCELED', '0', '0'))!, pick(order(2, 'MARKET', 'FILLED', '0.00990000', '16.86000000'))!, pick(order(3, 'STOP_LOSS', 'NEW', '0', '0'))!], false)
    expect(next.lines.map((l) => `${l.mark}${l.row.orderId} ${l.row.status}`)).toEqual(['~1 CANCELED', '+3 NEW'])
  })

  it('reads with a signed GET only, and prints no key, signature, client order id or time', async () => {
    let poll = 0
    const http = fakeHttp({
      'GET testnet.binance.vision/api/v3/allOrders': () => {
        poll += 1
        return poll === 1 ? [order(12051120, 'STOP_LOSS', 'NEW', '0.00000000', '0.00000000')] : [order(12051120, 'STOP_LOSS', 'CANCELED', '0.00000000', '0.00000000'), order(12051200, 'MARKET', 'FILLED', '0.00990000', '16.86000000')]
      },
    })
    const client = createBinanceClient({ keys: KEYS, base: SPOT_TESTNET_REST, timePath: '/api/v3/time', fetch: http.fetch, now: () => NOW })
    const lines: string[] = []
    await runProof({ client, symbol: 'ETHUSDT', limit: 6, everyMs: 1000, once: false, polls: 2, write: (line) => lines.push(line), sleep: async () => undefined })
    const out = lines.join('\n')
    for (const secret of [KEYS.apiKey, KEYS.apiSecret]) expect(out).not.toContain(secret)
    expect(out).not.toMatch(/signature=|timestamp=|clientOrderId|margin-plan|"time"|updateTime|workingTime|transactTime/)
    expect(out).not.toContain(String(NOW))
    expect(lines).toContain('  {"orderId":12051120,"side":"SELL","type":"STOP_LOSS","origQty":"0.00990000","executedQty":"0.00000000","cummulativeQuoteQty":"0.00000000","status":"NEW"}')
    expect(lines).toContain('~ {"orderId":12051120,"side":"SELL","type":"STOP_LOSS","origQty":"0.00990000","executedQty":"0.00000000","cummulativeQuoteQty":"0.00000000","status":"CANCELED"}')
    expect(lines).toContain('+ {"orderId":12051200,"side":"SELL","type":"MARKET","origQty":"0.00990000","executedQty":"0.00990000","cummulativeQuoteQty":"16.86000000","status":"FILLED"}')
    expect(lines[1]).toBe('GET https://testnet.binance.vision/api/v3/allOrders?symbol=ETHUSDT&limit=6 (signed; key, timestamp and signature not shown)')
    // Read-only: two signed GETs on allOrders, nothing else.
    expect(http.calls.map((c) => `${c.method} ${c.url.pathname}`)).toEqual(['GET /api/v3/allOrders', 'GET /api/v3/allOrders'])
    expect(http.calls.every((c) => c.url.searchParams.has('signature'))).toBe(true)
  })

  it('prints a Binance refusal without the key', async () => {
    const http = fakeHttp({ 'GET testnet.binance.vision/api/v3/allOrders': () => ({ status: 400, body: { code: -1100, msg: `Illegal characters found in parameter; key ${KEYS.apiKey}` } }) })
    const client = createBinanceClient({ keys: KEYS, base: SPOT_TESTNET_REST, timePath: '/api/v3/time', fetch: http.fetch, now: () => NOW })
    const lines: string[] = []
    await runProof({ client, symbol: 'ETHUSDT', limit: 6, everyMs: 1000, once: true, write: (line) => lines.push(line) })
    expect(lines.at(-1)).toMatch(/^! Binance testnet said: /)
    expect(lines.join('\n')).not.toContain(KEYS.apiKey)
  })
})
