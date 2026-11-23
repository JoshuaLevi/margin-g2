import { describe, expect, it } from 'vitest'
import { createHyperliquidVenue, HL_INFO_URL, info, isAddress, parseClearinghouse } from '../server/hyperliquid'
import { clearinghouse, HL_ADDRESS, hlRoutes, NOW } from './fixtures'
import { fakeHttp } from './fake-http'

describe('hyperliquid, read-only', () => {
  it('asks the public info endpoint with the address and nothing else', async () => {
    const http = fakeHttp(hlRoutes())
    const venue = createHyperliquidVenue({ address: HL_ADDRESS, fetch: http.fetch, now: () => NOW })
    expect(venue.writable).toBe(false)
    expect(venue.execute).toBeUndefined()
    await venue.snapshot()
    expect(http.calls.every((c) => c.method === 'POST' && c.url.toString() === HL_INFO_URL)).toBe(true)
    expect(JSON.parse(http.calls[0]!.body!)).toEqual({ type: 'clearinghouseState', user: HL_ADDRESS })
    expect(http.calls[0]!.headers).toEqual({ 'Content-Type': 'application/json' })
  })

  it('refuses any request type that could write', async () => {
    const http = fakeHttp(hlRoutes())
    await expect(info(http.fetch, { type: 'order' })).rejects.toThrow(/not a read-only Hyperliquid request/)
    await expect(info(http.fetch, { type: 'updateLeverage' })).rejects.toThrow(/read-only/)
    expect(http.calls).toHaveLength(0)
  })

  it('parses positions: side from szi, mark from value, liquidation distance, closest first', () => {
    const { positions, accountValue } = parseClearinghouse(clearinghouse)
    expect(accountValue).toBe(12_000)
    expect(positions.map((p) => p.symbol)).toEqual(['BTC', 'ETH', 'SOL'])
    const [btc, eth, sol] = positions
    expect(btc).toMatchObject({ id: 'hyperliquid:BTC', side: 'long', size: 0.25, markPrice: 60_000, entryPrice: 61_000, pnl: -250, leverage: 20, marginMode: 'isolated', badge: 'READ-ONLY', writable: false })
    expect(btc!.risk.kind).toBe('liq')
    expect(btc!.risk.distance).toBeCloseTo(0.025)
    expect(eth).toMatchObject({ side: 'short', size: 4, markPrice: 1_700, sizeText: '4' })
    expect(eth!.risk.distance).toBeCloseTo(150 / 1700)
    expect(sol!.risk).toEqual({ kind: 'none', price: null, distance: null, quantity: null, amount: null })
    // Liquidation covers the whole position: 0.25 BTC between 60,000 and 58,500.
    expect(btc!.risk).toMatchObject({ quantity: 0.25, amount: 375 })
  })

  it('rejects a strange answer and reports failures as a status, not a crash', async () => {
    expect(() => parseClearinghouse({ nope: true })).toThrow(/unexpected shape/)
    const down = createHyperliquidVenue({ address: HL_ADDRESS, fetch: fakeHttp({ 'POST api.hyperliquid.xyz/info': () => ({ status: 500, body: {} }) }).fetch })
    const snap = await down.snapshot()
    expect(snap.positions).toEqual([])
    expect(snap.status).toMatchObject({ ok: false, message: 'Hyperliquid answered 500' })
  })

  it('validates addresses', () => {
    expect(isAddress(HL_ADDRESS)).toBe(true)
    expect(isAddress('0x123')).toBe(false)
    expect(isAddress('hello')).toBe(false)
    expect(isAddress(null)).toBe(false)
  })

  it('adds a sparkline keyed on the last finished candle', async () => {
    const venue = createHyperliquidVenue({ address: HL_ADDRESS, fetch: fakeHttp(hlRoutes()).fetch, now: () => NOW })
    const snap = await venue.snapshot()
    expect(snap.positions[0]!.chart?.candles).toHaveLength(20)
    expect(snap.positions[0]!.chart?.candles.at(-1)).toEqual({ open: 131, high: 133, low: 130, close: 132 })
    expect(snap.positions[0]!.chart?.key).toMatch(/^candles-hl-BTC-\d+$/)
  })
})
