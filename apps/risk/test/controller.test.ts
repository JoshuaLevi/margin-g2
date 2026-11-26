import { describe, expect, it, vi } from 'vitest'
import type { MicPort } from '@headsup/core/glasses/mic'
import type { Api } from '../src/api'
import { createMarginApp } from '../src/controller'
import type { Interpretation } from '../shared/types'
import { planView, position, response, T0 } from './lens-helpers'

function harness(options: { demo: boolean; interpretation?: Interpretation; micOk?: boolean; orderAnswer?: unknown }) {
  let clock = T0
  const timers: Array<{ at: number; fn: () => void }> = []
  const calls: Array<{ method: string; path: string; body?: unknown }> = []
  const api: Api = {
    get: async <T>(path: string) => {
      calls.push({ method: 'GET', path })
      return response([position()]) as T
    },
    post: async <T>(path: string, body?: unknown) => {
      calls.push({ method: 'POST', path, body })
      if (path.startsWith('/api/me/command') || path.startsWith('/api/me/plan')) return (options.interpretation ?? { kind: 'plan', heard: null, plan: planView({ expiresAt: clock + 20_000 }) }) as T
      if (path.startsWith('/api/me/orders') && 'orderAnswer' in options) return options.orderAnswer as T
      if (path.startsWith('/api/me/orders')) return { ok: true, result: { kind: 'filled', side: 'SELL', quantity: '0.075', symbol: 'BTC', avgPrice: 60_100, notional: 4_507.5, quote: 'USDT', venueLabel: 'Binance DEMO', protection: [] } } as T
      return { ok: true } as T
    },
    put: async <T>() => ({ ok: true }) as T,
    del: async <T>() => ({ ok: true }) as T,
    bytes: async () => null,
    upload: async <T>(path: string, bytes: Uint8Array) => {
      calls.push({ method: 'UPLOAD', path, body: bytes.length })
      return { kind: 'plan', heard: 'close half', plan: planView({ expiresAt: clock + 20_000 }) } as T
    },
  }
  let pcmListener: ((pcm: Uint8Array) => void) | null = null
  const mic: MicPort = {
    start: vi.fn(async () => options.micOk ?? true),
    stop: vi.fn(async () => undefined),
    onPcm: (l) => {
      pcmListener = l
      return () => (pcmListener = null)
    },
  }
  const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn() }
  const app = createMarginApp({
    log,
    mic,
    images: { register: vi.fn(), has: () => false },
    requestRender: vi.fn(),
    now: () => clock,
    connect: async () => api,
    timer: (fn, ms) => void timers.push({ at: clock + ms, fn }),
    demo: options.demo,
  })
  const flush = () => new Promise((r) => setTimeout(r, 0))
  async function advance(ms: number) {
    clock += ms
    for (const t of timers.filter((x) => x.at <= clock)) {
      timers.splice(timers.indexOf(t), 1)
      t.fn()
    }
    await flush()
    await flush()
  }
  return { app, calls, mic, log, advance, flush, speak: (bytes: number) => pcmListener?.(new Uint8Array(bytes)), now: () => clock }
}

describe('controller', () => {
  it('opens a session, waits for the first data and polls with the demo flag', async () => {
    const h = harness({ demo: true })
    const app = await h.app
    expect(h.calls.slice(0, 2)).toEqual([
      { method: 'POST', path: '/api/me/session?demo=1', body: {} },
      { method: 'GET', path: '/api/me/positions?demo=1' },
    ])
    expect(app.screen(h.now()).name).toBe('session')
    await h.advance(4_000)
    expect(h.calls.filter((c) => c.method === 'GET')).toHaveLength(2)
    expect(h.log.info).toHaveBeenCalledWith('position=demo:BTC')
  })

  it('DEMO voice: scripted phrase through the real command endpoint, confirm, Yes, Filled', async () => {
    const h = harness({ demo: true })
    const app = await h.app
    app.onGesture({ type: 'menu', itemId: 1 }, h.now())
    expect(app.screen(h.now()).name).toBe('listen')
    await h.advance(2_500)
    expect(h.calls.find((c) => c.path === '/api/me/command?demo=1')).toMatchObject({ body: { positionId: 'demo:BTC', text: 'close half' } })
    expect(app.screen(h.now()).name).toBe('confirm')
    // The card is armed 700 ms after it appears.
    await h.advance(800)
    app.onGesture({ type: 'tap' }, h.now())
    await h.flush()
    // DEMO orders carry demo=1, so a device without the access code can still fill on the made-up venue.
    expect(h.calls.find((c) => c.path.startsWith('/api/me/orders'))).toMatchObject({ path: '/api/me/orders?demo=1', body: { planId: 'p1' } })
    expect(app.screen(h.now()).name).toBe('done')
    expect(h.log.info).toHaveBeenCalledWith('order=filled')
  })

  it('an order answer without a result never leaves the lens on Sending: it says the order may have gone through', async () => {
    // Seen under heavy load: a 2xx whose body could not be read reaches the lens as {}.
    for (const answer of [{}, { ok: true }, null]) {
      const h = harness({ demo: true, orderAnswer: answer })
      const app = await h.app
      app.onGesture({ type: 'menu', itemId: 1 }, h.now())
      await h.advance(2_500)
      await h.advance(800)
      app.onGesture({ type: 'tap' }, h.now())
      await h.flush()
      await h.flush()
      const screen = app.screen(h.now())
      expect(screen.name).not.toBe('confirm-sending')
      expect(JSON.stringify(screen)).toContain('may have gone through')
      expect(h.log.info).toHaveBeenCalledWith(expect.stringMatching(/^order=unknown/))
    }
  })

  it('real voice: records the glasses mic, uploads WAV on tap, shows the card', async () => {
    const h = harness({ demo: false })
    const app = await h.app
    app.onGesture({ type: 'tap' }, h.now())
    await h.flush()
    expect(h.mic.start).toHaveBeenCalled()
    h.speak(16_000)
    h.speak(16_000)
    app.onGesture({ type: 'tap' }, h.now() + 1_000)
    await h.flush()
    await h.flush()
    const upload = h.calls.find((c) => c.method === 'UPLOAD')!
    expect(upload).toEqual({ method: 'UPLOAD', path: '/api/me/voice?position=demo%3ABTC', body: 32_044 })
    expect(h.mic.stop).toHaveBeenCalled()
    expect(app.screen(h.now()).name).toBe('confirm')
  })

  it('says so when nothing was heard or the microphone does not start', async () => {
    const quiet = harness({ demo: false })
    const app = await quiet.app
    app.onGesture({ type: 'tap' }, quiet.now())
    await quiet.flush()
    app.onTick(quiet.now() + 5_000)
    await quiet.flush()
    expect(quiet.calls.some((c) => c.method === 'UPLOAD')).toBe(false)
    expect(app.state().mode).toMatchObject({ kind: 'notice', title: 'Say it again?', retry: true })
    const dead = harness({ demo: false, micOk: false })
    const app2 = await dead.app
    app2.onGesture({ type: 'tap' }, dead.now())
    await dead.flush()
    expect(app2.state().mode).toMatchObject({ kind: 'notice', title: 'Voice did not work' })
  })
})
