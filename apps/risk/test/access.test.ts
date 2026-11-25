// The access code: without it a device reaches neither the Binance testnet keys, nor
// Hyperliquid, nor OpenRouter. DEMO (?demo=1) still runs without it, on the made-up venue only.
import { describe, expect, it, vi } from 'vitest'
import { ACCESS_LOCKED, ACCESS_NEEDED } from '@headsup/server/access'
import type { OpenRouter } from '@headsup/server/openrouter'
import { memoryStore } from '@headsup/server/store'
import { pcmToWav } from '@headsup/core/audio/wav'
import { createApp } from '../server/app'
import { SET_UP_NEEDED } from '../shared/messages'
import { buildScreen } from '../src/lens/screens'
import * as m from '../src/session/machine'
import type { ExecResult, Interpretation, PositionsResponse, SetupStatus } from '../shared/types'
import { fakeHttp } from './fake-http'
import { futuresRoutes, HL_ADDRESS, hlRoutes, NOW } from './fixtures'
import { T0 } from './lens-helpers'

const ACCESS_CODE = 'margin-test-access-code-4kZ'
const KEYS = { BINANCE_TESTNET_API_KEY: 'test-api-key-1234567890', BINANCE_TESTNET_API_SECRET: 'test-api-secret-0987654321', OPENROUTER_API_KEY: 'test-openrouter-key-abcdef', HYPERLIQUID_ADDRESS: HL_ADDRESS, BINANCE_MARKET: 'futures', ENABLE_HYPERLIQUID: '1' }

async function setup(env: Record<string, string>) {
  const http = fakeHttp({ ...futuresRoutes(), ...hlRoutes() })
  const ai: OpenRouter = { transcribe: vi.fn(async () => ({ ok: true as const, text: 'close half' })), chat: vi.fn(async () => ({ ok: true as const, text: '{"action":"none"}' })) }
  const store = memoryStore()
  let n = 0
  const app = createApp({ store, env, now: () => NOW, fetch: http.fetch, openrouter: ai, newId: () => `plan${++n}` })
  const { secret, deviceId } = (await (await app.request('/api/devices', { method: 'POST' })).json()) as { secret: string; deviceId: string }
  const auth = { Authorization: `Bearer ${secret}` }
  const get = (path: string) => app.request(path, { headers: auth })
  const post = (path: string, body: unknown = {}, method = 'POST') => app.request(path, { method, headers: { ...auth, 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  return { app, http, ai, store, deviceId, auth, get, post }
}

describe('access code (Margin)', () => {
  it('refuses the real path to an unadmitted device, before any key is used', async () => {
    const s = await setup({ ...KEYS, ACCESS_CODE, VERCEL: '1' })
    for (const path of ['/api/me/positions', '/api/me/setup', '/api/me/settings', '/api/me/actions', '/api/me/status']) {
      const answer = await s.get(path)
      expect(answer.status, path).toBe(403)
      // Two ways in: the code, or a Binance testnet key of the wearer's own (test/own-keys.test.ts).
      expect(await answer.json()).toEqual({ ok: false, error: SET_UP_NEEDED })
    }
    expect((await s.post('/api/me/command', { positionId: 'binance:BTCUSDT', text: 'close half' })).status).toBe(403)
    expect((await s.post('/api/me/orders', { planId: 'plan1' })).status).toBe(403)
    expect(s.http.calls).toEqual([])
    expect(s.ai.chat).not.toHaveBeenCalled()

    expect((await s.post('/api/me/access', { code: 'wrong-code-wrong-code' })).status).toBe(403)
    expect((await s.post('/api/me/access', { code: ACCESS_CODE })).status).toBe(200)
    const body = (await (await s.get('/api/me/positions')).json()) as PositionsResponse
    expect(body.sources.map((x) => `${x.venue}:${x.ok}`)).toEqual(['binance:true', 'hyperliquid:true'])
  })

  it('reports the access state in /api/health and fails closed on Vercel without a code', async () => {
    const ok = await setup({ ...KEYS, ACCESS_CODE, VERCEL: '1' })
    const health = await (await ok.app.request('/api/health')).text()
    expect(JSON.parse(health)).toMatchObject({ ok: true, app: 'margin', access: { required: true, ready: true, problem: null } })
    expect(health).not.toContain(ACCESS_CODE)
    const locked = await setup({ ...KEYS, VERCEL: '1', ACCESS_CODE: 'too-short' })
    expect(await (await locked.app.request('/api/health')).json()).toMatchObject({ access: { ready: false, problem: 'ACCESS_CODE is shorter than 12 characters' } })
    const refused = await locked.get('/api/me/positions')
    expect(refused.status).toBe(503)
    expect(await refused.json()).toEqual({ ok: false, error: ACCESS_LOCKED })
  })

  it('DEMO runs the whole session without the code, even on a locked server, and uses no key', async () => {
    const s = await setup({ ...KEYS, VERCEL: '1' })
    expect((await s.post('/api/me/session?demo=1')).status).toBe(200)
    const first = (await (await s.get('/api/me/positions?demo=1')).json()) as PositionsResponse
    expect(first.positions.map((p) => p.id)).toEqual(['demo:BTCUSDT', 'demo:ETHUSDT', 'demo:ETH'])
    const plan = (await (await s.post('/api/me/plan?demo=1', { positionId: 'demo:BTCUSDT', intent: { kind: 'close', fraction: 0.5 }, source: 'alert' })).json()) as Interpretation
    if (plan.kind !== 'plan') throw new Error(plan.kind)
    const filled = (await (await s.post('/api/me/orders?demo=1', { planId: plan.plan.id })).json()) as { result: ExecResult }
    expect(filled.result).toMatchObject({ kind: 'filled', venueLabel: 'Binance spot DEMO' })
    // The scripted voice command: rules only, no OpenRouter fallback without the code.
    const unclear = (await (await s.post('/api/me/command?demo=1', { positionId: 'demo:BTCUSDT', text: 'buy the dip' })).json()) as Interpretation
    expect(unclear.kind).toBe('ask')
    expect((await s.post('/api/me/plans/cancel?demo=1', { planId: 'none' })).status).toBe(200)
    const voice = await s.app.request('/api/me/voice?demo=1&position=demo:BTC', { method: 'POST', headers: { ...s.auth, 'Content-Type': 'audio/wav' }, body: pcmToWav(new Uint8Array(32_000)) as BodyInit })
    expect(await voice.json()).toMatchObject({ kind: 'refused', message: ACCESS_NEEDED })
    expect((await s.post('/api/me/settings?demo=1', { corner: 'risk' }, 'PUT')).status).toBe(200)
    expect((await s.get('/api/me/actions?demo=1')).status).toBe(200)
    // The phone page's connections in DEMO: no live check, not the server's Hyperliquid address.
    const setupView = (await (await s.get('/api/me/setup?demo=1')).json()) as SetupStatus
    expect(setupView.hyperliquid?.address).toBeNull()
    expect(s.http.calls).toEqual([])
    expect(s.ai.chat).not.toHaveBeenCalled()
    expect(s.ai.transcribe).not.toHaveBeenCalled()
    // Without ?demo=1 the same device is still refused.
    expect((await s.get('/api/me/positions')).status).toBe(503)
  })

  it('a DEMO request never executes a real plan', async () => {
    const s = await setup({ ...KEYS, ACCESS_CODE })
    await s.store.set(`plan:${s.deviceId}:p1`, { venue: 'binance', expiresAt: NOW + 60_000 })
    const answer = await s.post('/api/me/orders?demo=1', { planId: 'p1' })
    expect(answer.status).toBe(403)
    expect(await answer.json()).toEqual({ ok: false, error: ACCESS_NEEDED })
    expect(s.http.calls).toEqual([])
    // It may not use the plan up either: the wearer's own Yes still finds it.
    expect(await s.store.get(`plan:${s.deviceId}:p1`)).not.toBeNull()
  })

  it('the lens says the code is needed instead of "can\'t reach"', () => {
    const page = buildScreen(m.onDataError(m.initialState(false, T0), ACCESS_NEEDED), T0)
    const lines = page.containers.flatMap((c) => (c.kind === 'text' ? [c.content] : []))
    expect(lines).toContain('Access code needed')
    expect(lines).toContain(ACCESS_NEEDED)
  })
})
