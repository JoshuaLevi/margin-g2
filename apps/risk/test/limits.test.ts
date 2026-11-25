// The daily voice budget: one unit per OpenRouter call, per device and for the whole server, so an
// open device (own key, no access code) cannot drain the shared OpenRouter key.
import { describe, expect, it, vi } from 'vitest'
import type { OpenRouter } from '@headsup/server/openrouter'
import { memoryStore } from '@headsup/server/store'
import { pcmToWav } from '@headsup/core/audio/wav'
import { createApp } from '../server/app'
import { AI_CALLS_PER_DAY, budgeted, createAiBudget, DAILY_VOICE_LIMIT, DEVICE_AI_CALLS_PER_DAY, limitFromEnv } from '../server/limits'
import { fakeHttp } from './fake-http'
import { NOW, spotRoutes } from './fixtures'

const DAY = 24 * 60 * 60_000

describe('createAiBudget', () => {
  it('gives each device its own budget inside the server budget, and starts again the next UTC day', async () => {
    let clock = NOW
    const budget = createAiBudget(memoryStore(), () => clock, { perDevice: 2, perDay: 3 })
    expect([await budget.take('a'), await budget.take('a'), await budget.take('a')]).toEqual([true, true, false])
    // The refused third call of A did not use a server unit: B still gets the last one.
    expect([await budget.take('b'), await budget.take('b')]).toEqual([true, false])
    clock += DAY
    expect(await budget.take('a')).toBe(true)
  })

  it('hands out exactly the budget when calls arrive at the same moment', async () => {
    const budget = createAiBudget(memoryStore(), () => NOW, { perDevice: 100, perDay: 5 })
    const results = await Promise.all(Array.from({ length: 12 }, (_, i) => budget.take(`d${i % 3}`)))
    expect(results.filter(Boolean)).toHaveLength(5)
  })

  it('reads the limits from the environment, with 50 per device and 300 per day by default', () => {
    expect([DEVICE_AI_CALLS_PER_DAY, AI_CALLS_PER_DAY]).toEqual([50, 300])
    expect(limitFromEnv(undefined, 300)).toBe(300)
    expect(limitFromEnv('120', 300)).toBe(120)
    for (const bad of ['', '0', '-3', '2.5', 'lots']) expect(limitFromEnv(bad, 300), bad).toBe(300)
  })

  it('budgeted OpenRouter does not call OpenRouter over the budget', async () => {
    const inner: OpenRouter = { transcribe: vi.fn(async () => ({ ok: true as const, text: 'close half' })), chat: vi.fn(async () => ({ ok: true as const, text: '{}' })) }
    const ai = budgeted(inner, async () => false)
    expect(await ai.transcribe(new Uint8Array(44))).toEqual({ ok: false, message: DAILY_VOICE_LIMIT, nothingHeard: false })
    expect(await ai.chat([{ role: 'user', content: 'x' }])).toEqual({ ok: false, message: DAILY_VOICE_LIMIT })
    expect(inner.transcribe).not.toHaveBeenCalled()
    expect(inner.chat).not.toHaveBeenCalled()
  })
})

describe('the voice route keeps the budget', () => {
  async function setup(env: Record<string, string>) {
    const ai: OpenRouter = { transcribe: vi.fn(async () => ({ ok: true as const, text: 'close half' })), chat: vi.fn(async () => ({ ok: true as const, text: '{"action":"none"}' })) }
    const app = createApp({ store: memoryStore(), env: { BINANCE_TESTNET_API_KEY: 'k'.repeat(40), BINANCE_TESTNET_API_SECRET: 's'.repeat(40), BINANCE_SYMBOLS: 'ETHUSDT', ...env }, now: () => NOW, fetch: fakeHttp(spotRoutes()).fetch, openrouter: ai })
    async function device() {
      const { secret } = (await (await app.request('/api/devices', { method: 'POST' })).json()) as { secret: string }
      const headers = { Authorization: `Bearer ${secret}` }
      return {
        voice: () => app.request('/api/me/voice?position=binance:ETHUSDT', { method: 'POST', headers: { ...headers, 'Content-Type': 'audio/wav' }, body: pcmToWav(new Uint8Array(32_000)) as BodyInit }),
        command: (text: string) => app.request('/api/me/command', { method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify({ positionId: 'binance:ETHUSDT', text }) }),
      }
    }
    return { ai, device }
  }

  it('answers 429 once the device used its budget, before anything reaches OpenRouter', async () => {
    const s = await setup({ MARGIN_DEVICE_DAILY_AI_CALLS: '2' })
    const a = await s.device()
    expect([(await a.voice()).status, (await a.voice()).status]).toEqual([200, 200])
    const over = await a.voice()
    expect(over.status).toBe(429)
    expect(await over.json()).toEqual({ ok: false, error: DAILY_VOICE_LIMIT })
    expect(s.ai.transcribe).toHaveBeenCalledTimes(2)
    // Another device has its own budget.
    expect((await (await s.device()).voice()).status).toBe(200)
  })

  it('answers 429 once the server used its budget, for every device', async () => {
    const s = await setup({ MARGIN_DAILY_AI_CALLS: '3' })
    const devices = [await s.device(), await s.device()]
    const statuses = [await devices[0]!.voice(), await devices[1]!.voice(), await devices[0]!.voice(), await devices[1]!.voice()].map((r) => r.status)
    expect(statuses).toEqual([200, 200, 200, 429])
    expect(s.ai.transcribe).toHaveBeenCalledTimes(3)
  })

  it('over the budget the AI fallback is skipped and the rules answer alone', async () => {
    const s = await setup({ MARGIN_DEVICE_DAILY_AI_CALLS: '1' })
    const a = await s.device()
    await a.voice()
    const answer = await a.command('do something clever')
    expect(answer.status).toBe(200)
    expect(await answer.json()).toMatchObject({ kind: 'ask' })
    expect(s.ai.chat).not.toHaveBeenCalled()
  })
})
