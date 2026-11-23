import { afterEach, describe, expect, it, vi } from 'vitest'
import { createOpenRouter, type OpenRouter } from '@headsup/server/openrouter'
import { memoryStore } from '@headsup/server/store'
import { pcmToWav } from '@headsup/core/audio/wav'
import type { ExecResult, Interpretation, PositionsResponse, SetupStatus } from '../shared/types'
import { createApp, hyperliquidEnabled } from '../server/app'
import { fakeHttp } from './fake-http'
import { futuresRoutes, HL_ADDRESS, hlRoutes, NOW, spotRoutes } from './fixtures'

const SECRET_ENV = {
  BINANCE_TESTNET_API_KEY: 'test-api-key-1234567890',
  BINANCE_TESTNET_API_SECRET: 'test-api-secret-0987654321',
  OPENROUTER_API_KEY: 'test-openrouter-key-abcdef',
}

function fakeAi(transcript: string): OpenRouter {
  return { transcribe: async () => ({ ok: true, text: transcript }), chat: async () => ({ ok: true, text: '{"action":"none"}' }) }
}

async function setup(options: { env?: Record<string, string>; ai?: OpenRouter | null; routes?: Record<string, never> } = {}) {
  let clock = NOW
  const http = fakeHttp({ ...spotRoutes(), ...futuresRoutes(), ...futuresRoutes({}, 'testnet.binancefuture.com'), ...hlRoutes(), ...(options.routes ?? {}) })
  let n = 0
  const app = createApp({ store: memoryStore(), env: options.env ?? {}, now: () => clock, fetch: http.fetch, openrouter: options.ai === undefined ? null : options.ai, newId: () => `plan${++n}` })
  const { secret } = (await (await app.request('/api/devices', { method: 'POST' })).json()) as { secret: string }
  const auth = { Authorization: `Bearer ${secret}` }
  const get = async <T>(path: string) => (await app.request(path, { headers: auth })).json() as Promise<T>
  const send = (path: string, body: unknown, method = 'POST') => app.request(path, { method, headers: { ...auth, 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  const post = async <T>(path: string, body: unknown) => (await send(path, body)).json() as Promise<T>
  return { app, http, auth, get, post, send, advance: (ms: number) => (clock += ms) }
}

afterEach(() => vi.restoreAllMocks())

describe('server basics', () => {
  it('answers health, registers a device and knows it by its secret', async () => {
    const app = createApp({ store: memoryStore(), env: {}, now: () => 0 })
    expect((await app.request('/api/health')).status).toBe(200)
    const { secret } = (await (await app.request('/api/devices', { method: 'POST' })).json()) as { secret: string }
    expect((await app.request('/api/me/status')).status).toBe(401)
    expect((await app.request('/api/me/status', { headers: { Authorization: `Bearer ${secret}` } })).status).toBe(200)
    expect((await app.request('/api/me/positions')).status).toBe(401)
  })
})

describe('DEMO: the real spot path on an in-memory testnet, without keys', () => {
  it('a held position with its stop drifts into the alert; close half keeps the stop on the rest', async () => {
    const s = await setup()
    await s.post('/api/me/session?demo=1', {})
    const first = await s.get<PositionsResponse>('/api/me/positions?demo=1')
    expect(first.demo).toBe(true)
    expect(first.positions.map((p) => `${p.id} ${p.badge}`)).toEqual(['demo:BTCUSDT DEMO', 'demo:ETHUSDT DEMO'])
    // ETH: coins the testnet gave, so no entry and no stop; the session still counts.
    expect(first.positions[1]).toMatchObject({ marginMode: 'spot', size: 1.2, entryPrice: null, entryPnl: null, pnlBasis: 'session', risk: { kind: 'none' } })
    const btc = first.positions[0]!
    // Two made-up buys (entry 61,600) and a stop at 60,000 on all 0.15 BTC.
    expect(btc).toMatchObject({ marginMode: 'spot', size: 0.15, pnlBasis: 'session', pnl: 0, stopPrice: 60_000, risk: { kind: 'stop', price: 60_000, quantity: 0.15 } })
    expect(btc.entryPrice).toBeCloseTo(61_600)
    expect(btc.risk.distance!).toBeGreaterThan(0.025)
    s.advance(25_000)
    const later = (await s.get<PositionsResponse>('/api/me/positions?demo=1')).positions[0]!
    expect(later.risk.distance!).toBeLessThan(0.02)
    expect(later.pnl!).toBeLessThan(0)

    const plan = await s.post<Interpretation>('/api/me/plan?demo=1', { positionId: 'demo:BTCUSDT', intent: { kind: 'close', fraction: 0.5 }, source: 'alert' })
    expect(plan).toMatchObject({ kind: 'plan', plan: { question: 'Close 0.075 BTC long on DEMO?', badge: 'DEMO', note: '0.075 BTC left · stop 60,000 covers it' } })
    if (plan.kind !== 'plan') return
    const filled = (await s.post<{ ok: boolean; result: ExecResult }>('/api/me/orders', { planId: plan.plan.id })).result
    expect(filled).toMatchObject({ kind: 'filled', quantity: '0.07500000', symbol: 'BTC', venueLabel: 'Binance spot DEMO', protection: [{ kind: 'stop', stopPrice: 60_000, quantity: '0.07500', ok: true }] })
    const after = (await s.get<PositionsResponse>('/api/me/positions?demo=1')).positions[0]!
    expect(after).toMatchObject({ size: 0.075, stopPrice: 60_000, risk: { kind: 'stop', quantity: 0.075 } })
    // The session keeps what the sold half did: same price, same session P&L.
    expect(after.pnl!).toBeCloseTo(later.pnl!, 0)
    const { actions } = await s.get<{ actions: Array<{ result: string; source: string }> }>('/api/me/actions')
    expect(actions[0]).toMatchObject({ source: 'alert', result: expect.stringMatching(/^filled 0.075 BTC at 6\d,\d{3}; stop 60,000 set again on 0.075$/) })
    // Nothing left the server in DEMO mode.
    expect(s.http.calls).toHaveLength(0)
  })

  it('reads a typed (scripted) voice command with the real parser, for both pairs', async () => {
    const s = await setup()
    const stop = await s.post<Interpretation>('/api/me/command?demo=1', { positionId: 'demo:BTCUSDT', text: 'stop at 60,500' })
    expect(stop).toMatchObject({ kind: 'plan', heard: 'stop at 60,500', plan: { kind: 'stop', question: 'Stop at 60,500 for 0.15 BTC on DEMO?', note: 'Replaces your stop at 60,000' } })
    if (stop.kind === 'plan') expect((await s.post<{ result: ExecResult }>('/api/me/orders', { planId: stop.plan.id })).result).toMatchObject({ kind: 'set', what: 'stop', stopPrice: 60_500 })
    expect((await s.get<PositionsResponse>('/api/me/positions?demo=1')).positions[0]).toMatchObject({ stopPrice: 60_500, risk: { quantity: 0.15 } })
    const eth = await s.post<Interpretation>('/api/me/command?demo=1', { positionId: 'demo:ETHUSDT', text: 'close all' })
    expect(eth).toMatchObject({ kind: 'plan', plan: { question: 'Close 1.2 ETH long on DEMO?', note: 'Closes the whole position' } })
    const unclear = await s.post<Interpretation>('/api/me/command?demo=1', { positionId: 'demo:BTCUSDT', text: 'buy the dip' })
    expect(unclear).toMatchObject({ kind: 'ask' })
  })
})

describe('Hyperliquid stays behind ENABLE_HYPERLIQUID (off by default)', () => {
  it('without the flag: no Hyperliquid venue, status, setup row, privacy lines or DEMO stand-in, even with an address', async () => {
    const s = await setup({ env: { ...SECRET_ENV, HYPERLIQUID_ADDRESS: HL_ADDRESS }, ai: fakeAi('x') })
    await s.send('/api/me/settings', { hlAddress: HL_ADDRESS }, 'PUT')
    const body = await s.get<PositionsResponse>('/api/me/positions')
    expect(body.sources.map((x) => x.venue)).toEqual(['binance'])
    expect(body.positions.every((p) => p.venue === 'binance')).toBe(true)
    expect(s.http.calls.some((c) => c.url.host === 'api.hyperliquid.xyz')).toBe(false)
    expect((await s.get<SetupStatus>('/api/me/setup')).hyperliquid).toBeNull()
    expect((await s.get<PositionsResponse>('/api/me/positions?demo=1')).positions.map((p) => p.id)).toEqual(['demo:BTCUSDT', 'demo:ETHUSDT'])
    expect(await (await s.app.request('/privacy')).text()).not.toMatch(/hyperliquid/i)
  })

  it('with the flag: the read-only venue, its DEMO stand-in that refuses writes, and its privacy lines', async () => {
    const s = await setup({ env: { ...SECRET_ENV, HYPERLIQUID_ADDRESS: HL_ADDRESS, ENABLE_HYPERLIQUID: '1' } })
    expect((await s.get<PositionsResponse>('/api/me/positions')).sources.map((x) => x.venue)).toEqual(['binance', 'hyperliquid'])
    const demo = await s.get<PositionsResponse>('/api/me/positions?demo=1')
    expect(demo.positions.find((p) => p.id === 'demo:ETH')).toMatchObject({ badge: 'DEMO READ-ONLY', writable: false })
    expect(await s.post<Interpretation>('/api/me/command?demo=1', { positionId: 'demo:ETH', text: 'close all' })).toMatchObject({ kind: 'refused', message: expect.stringMatching(/read-only/) })
    expect(await (await s.app.request('/privacy')).text()).toContain('api.hyperliquid.xyz/info')
  })

  it('reads the flag strictly: only 1, true, on or yes turn it on', () => {
    for (const on of ['1', 'true', 'ON', ' yes ']) expect(hyperliquidEnabled({ ENABLE_HYPERLIQUID: on }), on).toBe(true)
    for (const off of [undefined, '', '0', 'false', 'off', 'hyperliquid']) expect(hyperliquidEnabled({ ENABLE_HYPERLIQUID: off }), String(off)).toBe(false)
  })
})

describe('one card, one order', () => {
  it('two confirms of the same plan at the same moment send one order', async () => {
    const s = await setup()
    const plan = await s.post<Interpretation>('/api/me/plan?demo=1', { positionId: 'demo:BTCUSDT', intent: { kind: 'close', fraction: 0.5 } })
    if (plan.kind !== 'plan') throw new Error(plan.kind)
    const [a, b] = await Promise.all([s.send('/api/me/orders', { planId: plan.plan.id }), s.send('/api/me/orders', { planId: plan.plan.id })])
    // The plan is claimed atomically: the second one finds it used up.
    expect([a.status, b.status].sort()).toEqual([200, 404])
    expect((await s.get<PositionsResponse>('/api/me/positions?demo=1')).positions[0]!.size).toBe(0.075)
  })
})

describe('real path: Binance USD-M futures testnet (BINANCE_MARKET=futures) and Hyperliquid', () => {
  const env = { ...SECRET_ENV, HYPERLIQUID_ADDRESS: HL_ADDRESS, BINANCE_MARKET: 'futures', ENABLE_HYPERLIQUID: '1' }

  it('shows futures positions with leverage and liquidation next to Hyperliquid, all on testnet hosts', async () => {
    const s = await setup({ env })
    const body = await s.get<PositionsResponse>('/api/me/positions')
    expect(body.sources.map((x) => `${x.venue}:${x.ok}`)).toEqual(['binance:true', 'hyperliquid:true'])
    expect(body.positions.map((p) => p.id)).toEqual(['binance:BTCUSDT', 'binance:ETHUSDT', 'hyperliquid:BTC', 'hyperliquid:ETH', 'hyperliquid:SOL'])
    expect(body.positions[0]).toMatchObject({ leverage: 20, pnlBasis: 'entry', badge: 'TESTNET', risk: { kind: 'liq', price: 59_100 }, stopPrice: 59_500 })
    expect(s.http.calls.filter((c) => c.url.pathname.startsWith('/fapi')).every((c) => c.url.host === 'demo-fapi.binance.com')).toBe(true)
  })

  it('voice "stop at 60,000" becomes a STOP_MARKET algo order on the futures testnet after Yes', async () => {
    // 0.25 BTC at 60,000 is 15,000 USDT: over the default 10,000 cap, so this test raises it.
    const s = await setup({ env: { ...env, RISK_MAX_ORDER_USD: '50000' }, ai: fakeAi('Stop at 60,000.') })
    const heard = (await (await s.app.request('/api/me/voice?position=binance:BTCUSDT', { method: 'POST', headers: { ...s.auth, 'Content-Type': 'audio/wav' }, body: pcmToWav(new Uint8Array(32_000)) as BodyInit })).json()) as Interpretation
    expect(heard).toMatchObject({ kind: 'plan', plan: { question: 'Stop at 60,000 for 0.25 BTC on TESTNET?', note: 'Replaces your stop at 59,500' } })
    if (heard.kind !== 'plan') return
    expect((await s.post<{ ok: boolean; result: ExecResult }>('/api/me/orders', { planId: heard.plan.id })).result).toMatchObject({ kind: 'set', what: 'stop', stopPrice: 60_000 })
    const writes = s.http.calls.filter((c) => c.method !== 'GET' && c.url.host !== 'api.hyperliquid.xyz')
    expect(writes.map((c) => `${c.method} ${c.url.host}${c.url.pathname} ${c.url.searchParams.get('type') ?? ''}`)).toEqual(['DELETE demo-fapi.binance.com/fapi/v1/algoOrder ', 'POST demo-fapi.binance.com/fapi/v1/algoOrder STOP_MARKET'])
  })

  it('BINANCE_FUTURES_HOST=testnet uses testnet.binancefuture.com; an unknown value stops the server at start', async () => {
    const s = await setup({ env: { ...env, BINANCE_FUTURES_HOST: 'testnet' } })
    await s.get<PositionsResponse>('/api/me/positions')
    expect(s.http.calls.filter((c) => c.url.pathname.startsWith('/fapi')).every((c) => c.url.host === 'testnet.binancefuture.com')).toBe(true)
    expect(() => createApp({ store: memoryStore(), env: { ...env, BINANCE_FUTURES_HOST: 'fapi.binance.com' }, now: () => NOW })).toThrow(/not a Binance testnet/)
  })
})

describe('real path: Binance spot testnet (the default) and Hyperliquid (ENABLE_HYPERLIQUID)', () => {
  const env = { ...SECRET_ENV, HYPERLIQUID_ADDRESS: HL_ADDRESS, ENABLE_HYPERLIQUID: '1' }

  it('merges Binance and Hyperliquid positions, with session PnL where the entry is unknown', async () => {
    const s = await setup({ env })
    const body = await s.get<PositionsResponse>('/api/me/positions')
    expect(body.sources.map((x) => `${x.venue}:${x.ok}`)).toEqual(['binance:true', 'hyperliquid:true'])
    expect(body.positions.map((p) => p.id)).toEqual(['binance:BTCUSDT', 'binance:ETHUSDT', 'hyperliquid:BTC', 'hyperliquid:ETH', 'hyperliquid:SOL'])
    const eth = body.positions.find((p) => p.id === 'binance:ETHUSDT')!
    // Spot: the hero is P&L since the session started; the cost basis comes from your own fills.
    expect(eth).toMatchObject({ pnlBasis: 'session', pnl: 0, entryPnl: null })
    expect(body.positions[0]).toMatchObject({ pnlBasis: 'session', pnl: 0, entryPrice: 59_200, badge: 'TESTNET' })
    expect(body.positions[0]!.entryPnl).toBeCloseTo(400)
    expect(body.positions[0]).not.toHaveProperty('fills')
    expect(body.positions.find((p) => p.id === 'hyperliquid:BTC')).toMatchObject({ badge: 'READ-ONLY', writable: false })
    expect(body.positions[0]).not.toHaveProperty('trading')
    // Every Binance call went to the testnet, every Hyperliquid call to the info endpoint.
    expect(s.http.calls.every((c) => c.url.host === 'testnet.binance.vision' || c.url.toString() === 'https://api.hyperliquid.xyz/info')).toBe(true)
  })

  it('voice: transcribes, plans, and only the Yes sends a reduce-only order to the testnet', async () => {
    const s = await setup({ env, ai: fakeAi('Close half.') })
    const wav = pcmToWav(new Uint8Array(32_000))
    const heard = (await (await s.app.request('/api/me/voice?position=binance:ETHUSDT', { method: 'POST', headers: { ...s.auth, 'Content-Type': 'audio/wav' }, body: wav as BodyInit })).json()) as Interpretation
    expect(heard).toMatchObject({ kind: 'plan', heard: 'Close half.', plan: { question: 'Close 1 ETH long on TESTNET?' } })
    const binancePosts = () => s.http.calls.filter((c) => c.method === 'POST' && c.url.host === 'testnet.binance.vision')
    expect(binancePosts()).toHaveLength(0)
    if (heard.kind !== 'plan') return
    const res = await s.post<{ ok: boolean; result: ExecResult }>('/api/me/orders', { planId: heard.plan.id })
    expect(res.ok).toBe(true)
    const order = binancePosts()[0]!
    expect(order.url.host).toBe('testnet.binance.vision')
    expect(order.url.searchParams.get('side')).toBe('SELL')
    expect(order.url.searchParams.get('quantity')).toBe('1.0000')
    // The plan is single use.
    expect((await s.send('/api/me/orders', { planId: heard.plan.id })).status).toBe(404)
  })

  it('voice close half with a stop on every coin: the card says the stop moves, and it is set again on the rest', async () => {
    const routes = {
      'GET testnet.binance.vision/api/v3/account': () => ({ canTrade: true, balances: [{ asset: 'BTC', free: '0.00000000', locked: '0.50000000' }, { asset: 'USDT', free: '10000.00000000', locked: '0.00000000' }] }),
      'GET testnet.binance.vision/api/v3/openOrders': (c: { url: URL }) => (c.url.searchParams.get('symbol') === 'BTCUSDT' ? [{ symbol: 'BTCUSDT', orderId: 4242, side: 'SELL', type: 'STOP_LOSS', stopPrice: '57000.00000000', origQty: '0.50000000', executedQty: '0.00000000', status: 'NEW' }] : []),
    } as unknown as Record<string, never>
    const s = await setup({ env: { ...env, RISK_MAX_ORDER_USD: '50000' }, ai: fakeAi('Close half.'), routes })
    const heard = (await (await s.app.request('/api/me/voice?position=binance:BTCUSDT', { method: 'POST', headers: { ...s.auth, 'Content-Type': 'audio/wav' }, body: pcmToWav(new Uint8Array(32_000)) as BodyInit })).json()) as Interpretation
    expect(heard).toMatchObject({ kind: 'plan', plan: { question: 'Close 0.25 BTC long on TESTNET?', note: '0.25 BTC left · stop 57,000 covers it' } })
    if (heard.kind !== 'plan') return
    const res = await s.post<{ ok: boolean; result: ExecResult }>('/api/me/orders', { planId: heard.plan.id })
    expect(res.result).toMatchObject({ kind: 'filled', protection: [{ kind: 'stop', stopPrice: 57_000, quantity: '0.25000', ok: true }] })
    const writes = s.http.calls.filter((c) => c.method !== 'GET' && c.url.host === 'testnet.binance.vision')
    expect(writes.map((c) => `${c.method} ${c.url.searchParams.get('type') ?? c.url.searchParams.get('orderId')} ${c.url.searchParams.get('quantity') ?? ''}`.trim())).toEqual(['DELETE 4242', 'POST MARKET 0.25000', 'POST STOP_LOSS 0.25000'])
    const { actions } = await s.get<{ actions: Array<{ result: string }> }>('/api/me/actions')
    expect(actions[0]!.result).toBe('filled 0.25 BTC at 60,000; stop 57,000 set again on 0.25')
  })

  it('the actions log reads like the lens: whole prices from 1,000 up, quantities without trailing zeros', async () => {
    // The live capture's numbers: one fill at 1,740.90 for 0.2977 averages to 1740.8999999999999 in floats.
    const routes = {
      'GET testnet.binance.vision/api/v3/account': () => ({ canTrade: true, balances: [{ asset: 'ETH', free: '0.00000000', locked: '0.59550000' }, { asset: 'USDT', free: '10000.00000000', locked: '0.00000000' }] }),
      'GET testnet.binance.vision/api/v3/ticker/price': () => [{ symbol: 'BTCUSDT', price: '60000.00000000' }, { symbol: 'ETHUSDT', price: '1741.00000000' }],
      'GET testnet.binance.vision/api/v3/openOrders': (c: { url: URL }) => (c.url.searchParams.get('symbol') === 'ETHUSDT' ? [{ symbol: 'ETHUSDT', orderId: 11893246, side: 'SELL', type: 'STOP_LOSS', stopPrice: '1660.00000000', origQty: '0.59550000', executedQty: '0.00000000', status: 'NEW' }] : []),
      'POST testnet.binance.vision/api/v3/order': (c: { url: URL }) =>
        c.url.searchParams.get('type') === 'MARKET'
          ? { symbol: 'ETHUSDT', orderId: 11893332, status: 'FILLED', executedQty: '0.29770000', cummulativeQuoteQty: '518.26593000', fills: [{ price: '1740.90000000', qty: '0.29770000', commission: '0', commissionAsset: 'USDT' }] }
          : { symbol: 'ETHUSDT', orderId: 11893333, status: 'NEW' },
    } as unknown as Record<string, never>
    const s = await setup({ env, routes })
    const plan = await s.post<Interpretation>('/api/me/plan', { positionId: 'binance:ETHUSDT', intent: { kind: 'close', fraction: 0.5 } })
    if (plan.kind !== 'plan') throw new Error(plan.kind)
    await s.post('/api/me/orders', { planId: plan.plan.id })
    const stop = await s.post<Interpretation>('/api/me/command', { positionId: 'binance:ETHUSDT', text: 'stop at 1662.5' })
    if (stop.kind === 'plan') await s.post('/api/me/orders', { planId: stop.plan.id })
    const { actions } = await s.get<{ actions: Array<{ result: string }> }>('/api/me/actions')
    expect(actions.map((a) => a.result)).toEqual(['set at 1,663', 'filled 0.2977 ETH at 1,741; stop 1,660 set again on 0.2978'])
  })

  it('no answer from Binance and no way to look the order up: 504, and the card never says "Not placed"', async () => {
    const lost = () => {
      throw Object.assign(new Error('aborted'), { name: 'AbortError' })
    }
    const s = await setup({ env, routes: { 'POST testnet.binance.vision/api/v3/order': lost, 'GET testnet.binance.vision/api/v3/order': lost } as unknown as Record<string, never> })
    const plan = await s.post<Interpretation>('/api/me/plan', { positionId: 'binance:ETHUSDT', intent: { kind: 'close', fraction: 0.5 } })
    if (plan.kind !== 'plan') throw new Error(plan.kind)
    const res = await s.send('/api/me/orders', { planId: plan.plan.id })
    expect(res.status).toBe(504)
    expect(await res.json()).toEqual({ ok: false, error: 'No answer from Binance testnet: the sale may have gone through. Check before you try again.' })
  })

  it("voice: silence is Didn't catch that, with no model call and no plan", async () => {
    const fetcher = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ choices: [{ message: { content: 'Close all.' } }] }) }))
    const s = await setup({ env, ai: createOpenRouter('test-key', fetcher) })
    const res = await s.app.request('/api/me/voice?position=binance:ETHUSDT', { method: 'POST', headers: { ...s.auth, 'Content-Type': 'audio/wav' }, body: pcmToWav(new Uint8Array(32_000)) as BodyInit })
    expect(await res.json()).toEqual({ kind: 'ask', heard: null, message: "Didn't catch that. Tap to try again." })
    expect(fetcher).not.toHaveBeenCalled()
  })

  it('refuses Hyperliquid writes, plans over the cap, expired cards and bad audio', async () => {
    const s = await setup({ env, ai: fakeAi('close all') })
    expect(await s.post<Interpretation>('/api/me/plan', { positionId: 'hyperliquid:BTC', intent: { kind: 'close', fraction: 1 } })).toMatchObject({ kind: 'refused', message: expect.stringMatching(/read-only/) })
    await s.send('/api/me/settings', { capUsd: 1_000 }, 'PUT')
    expect(await s.post<Interpretation>('/api/me/plan', { positionId: 'binance:BTCUSDT', intent: { kind: 'close', fraction: 0.5 } })).toMatchObject({ kind: 'refused', message: expect.stringMatching(/over your cap of 1,000/) })
    const ok = await s.post<Interpretation>('/api/me/plan', { positionId: 'binance:ETHUSDT', intent: { kind: 'close', fraction: 0.25 } })
    if (ok.kind !== 'plan') throw new Error(ok.kind)
    s.advance(60_000)
    expect((await s.send('/api/me/orders', { planId: ok.plan.id })).status).toBe(409)
    expect((await s.send('/api/me/orders', { planId: 'nope' })).status).toBe(404)
    expect((await s.app.request('/api/me/voice', { method: 'POST', headers: s.auth, body: 'hello' })).status).toBe(400)
    expect(s.http.calls.some((c) => c.method === 'POST' && c.url.host === 'testnet.binance.vision')).toBe(false)
  })

  it('without an OpenRouter key voice says so and the menu still works', async () => {
    const s = await setup({ env })
    const res = (await (await s.app.request('/api/me/voice', { method: 'POST', headers: s.auth, body: pcmToWav(new Uint8Array(100)) as BodyInit })).json()) as Interpretation
    expect(res).toMatchObject({ kind: 'refused', message: expect.stringMatching(/OPENROUTER_API_KEY/) })
  })

  it('a Binance failure is a status in plain words, and Hyperliquid still shows', async () => {
    const s = await setup({ env, routes: { 'GET testnet.binance.vision/api/v3/account': (() => ({ status: 500, body: { code: -1000, msg: 'An unknown error occurred while processing the request.' } })) as never } })
    const body = await s.get<PositionsResponse>('/api/me/positions')
    expect(body.sources[0]).toMatchObject({ venue: 'binance', ok: false, message: 'Binance testnet said: An unknown error occurred while processing the request.' })
    expect(body.positions.every((p) => p.venue === 'hyperliquid')).toBe(true)
  })
})

describe('settings, setup and secrets', () => {
  it('validates settings and uses the phone address before HYPERLIQUID_ADDRESS', async () => {
    const s = await setup({ env: { RISK_MAX_ORDER_USD: '5000', ENABLE_HYPERLIQUID: 'on' } })
    expect((await s.send('/api/me/settings', { thresholdPct: 0.1 }, 'PUT')).status).toBe(422)
    expect((await s.send('/api/me/settings', { capUsd: 6000 }, 'PUT')).status).toBe(422)
    expect((await s.send('/api/me/settings', { hlAddress: 'nope' }, 'PUT')).status).toBe(422)
    expect((await s.send('/api/me/settings', { corner: 'moon' }, 'PUT')).status).toBe(422)
    const saved = (await (await s.send('/api/me/settings', { thresholdPct: 3, capUsd: 2500, hlAddress: HL_ADDRESS, corner: 'risk' }, 'PUT')).json()) as { settings: unknown }
    expect(saved.settings).toEqual({ thresholdPct: 3, capUsd: 2500, hlAddress: HL_ADDRESS, corner: 'risk' })
    const body = await s.get<PositionsResponse>('/api/me/positions')
    expect(body.settings.thresholdPct).toBe(3)
    expect(body.sources.find((x) => x.venue === 'binance')).toMatchObject({ configured: false, message: 'Add the Binance spot testnet keys on the server (SETUP.md)' })
    expect(body.sources.find((x) => x.venue === 'hyperliquid')).toMatchObject({ configured: true, ok: true })
  })

  it('setup reports what is set and never a secret value, also not in logs', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const s = await setup({ env: { ...SECRET_ENV, HYPERLIQUID_ADDRESS: HL_ADDRESS, ENABLE_HYPERLIQUID: 'true' }, ai: fakeAi('x') })
    const res = await s.app.request('/api/me/setup', { headers: s.auth })
    const text = await res.text()
    const body = JSON.parse(text) as SetupStatus
    expect(body.binance).toMatchObject({ configured: true, market: 'spot', ok: true, host: 'testnet.binance.vision' })
    expect(body.hyperliquid).toMatchObject({ address: HL_ADDRESS, from: 'env', ok: true })
    expect(body.hyperliquid!.address).toBe(HL_ADDRESS)
    expect(body.openrouter.configured).toBe(true)
    for (const value of Object.values(SECRET_ENV)) {
      expect(text).not.toContain(value)
      for (const call of errors.mock.calls) expect(JSON.stringify(call)).not.toContain(value)
    }
  })
})
