// Privacy and safety: a page anyone can read, OpenRouter told not to keep anything, and one call
// that forgets everything Margin keeps for a device.
import { describe, expect, it, vi } from 'vitest'
import { memoryStore } from '@headsup/server/store'
import { pcmToWav } from '@headsup/core/audio/wav'
import { createMarginAi } from '../server/ai'
import { createApp } from '../server/app'
import { NOW } from './fixtures'

describe('privacy page', () => {
  it('is served without a device or the access code, as a static page with a strict policy', async () => {
    const app = createApp({ store: memoryStore(), env: { ACCESS_CODE: 'margin-test-access-code-4kZ', VERCEL: '1', BINANCE_TESTNET_API_KEY: 'test-api-key-1234567890', BINANCE_TESTNET_API_SECRET: 'test-api-secret-0987654321' }, now: () => NOW })
    const res = await app.request('/privacy')
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toMatch(/^text\/html/)
    expect(res.headers.get('content-security-policy')).toBe("default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; font-src 'self'")
    const html = await res.text()
    for (const words of ['What is stored, and for how long', 'Until the next session', '15 minutes and 1 hour', 'data_collection &quot;deny&quot;', 'Forget my data', 'Testnet only, in code', 'Only reduces', 'Size cap', 'A confirm card with the destination', 'Not financial advice', 'A session, not a pager', 'Your key or the access code']) {
      expect(html, words).toContain(words)
    }
    // Margin is a Binance spot testnet app: the optional Hyperliquid venue is off here.
    expect(html).not.toMatch(/hyperliquid/i)
    for (const secret of ['margin-test-access-code-4kZ', 'test-api-key-1234567890', 'test-api-secret-0987654321']) expect(html).not.toContain(secret)
    expect(html).not.toMatch(/20\d\d/)
  })

  it('lists your own testnet key (encrypted, never sent back, deleted by Forget my data) and the daily voice counts', async () => {
    const html = await (await createApp({ store: memoryStore(), env: {}, now: () => NOW }).request('/privacy')).text()
    for (const words of ['Your Binance testnet key and secret', 'encrypted (AES-256-GCM) under your device', 'Until Remove my key or Forget my data', 'never sent back to the phone page or the glasses', 'A key that fails the check is not stored', 'deletes your own key, settings', 'a count, no text', 'Forget my data does not reset it']) {
      expect(html, words).toContain(words)
    }
  })
})

describe('OpenRouter is told not to keep anything', () => {
  it('sends provider.data_collection deny with the transcript request and with the AI parser', async () => {
    const bodies: Array<Record<string, unknown>> = []
    const fetcher = vi.fn(async (_url: string, init: { body: string }) => {
      bodies.push(JSON.parse(init.body) as Record<string, unknown>)
      return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: '{"action":"none"}' } }] }) }
    })
    const ai = createMarginAi('test-openrouter-key-abcdef', fetcher)
    // A loud tone, so the silence gate lets it through to the model.
    const pcm = new Uint8Array(32_000)
    for (let i = 0; i < pcm.length; i += 2) pcm[i + 1] = i % 64 < 32 ? 0x40 : 0xc0
    await ai.transcribe(pcmToWav(pcm), 'hint')
    await ai.chat([{ role: 'user', content: 'x' }])
    expect(bodies).toHaveLength(2)
    for (const body of bodies) expect(body.provider).toEqual({ data_collection: 'deny' })
  })
})

describe('forget my data', () => {
  it('deletes settings, actions, session, cards and DEMO state of this device only', async () => {
    const store = memoryStore()
    const app = createApp({ store, env: {}, now: () => NOW, openrouter: null })
    const register = async () => (await (await app.request('/api/devices', { method: 'POST' })).json()) as { secret: string; deviceId: string }
    const me = await register()
    const other = await register()
    const headers = { Authorization: `Bearer ${me.secret}`, 'Content-Type': 'application/json' }
    await app.request('/api/me/session?demo=1', { method: 'POST', headers, body: '{}' })
    await app.request('/api/me/settings', { method: 'PUT', headers, body: JSON.stringify({ thresholdPct: 3 }) })
    await app.request('/api/me/positions?demo=1', { headers })
    await app.request('/api/me/plan?demo=1', { method: 'POST', headers, body: JSON.stringify({ positionId: 'demo:BTCUSDT', intent: { kind: 'close', fraction: 0.5 } }) })
    await store.set(`settings:${other.deviceId}`, { thresholdPct: 4 })
    const mine = async () => (await store.list('')).map((r) => r.key).filter((k) => k.includes(me.deviceId) && !k.startsWith('device:') && !k.startsWith('access:'))
    expect((await mine()).length).toBeGreaterThanOrEqual(4)

    const res = await app.request('/api/me/data', { method: 'DELETE', headers })
    expect(res.status).toBe(200)
    expect(await mine()).toEqual([])
    expect(await store.get(`settings:${other.deviceId}`)).toEqual({ thresholdPct: 4 })
    // Without a device secret nothing is deleted.
    expect((await app.request('/api/me/data', { method: 'DELETE' })).status).toBe(401)
  })
})
