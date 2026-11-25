// A Binance testnet key of the wearer's own: sealed on the server, never sent back, never logged,
// and the only account that device trades on. The shared account stays for devices admitted with
// the access code. All keys here are made up.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ACCESS_LOCKED } from '@headsup/server/access'
import { SEALED_MARK } from '@headsup/server/sealed'
import { memoryStore } from '@headsup/server/store'
import { createApp, KEY_CHANGED } from '../server/app'
import { SET_UP_NEEDED } from '../server/gate'
import { TOO_MANY_KEY_TRIES } from '../server/key-routes'
import { createKeyStore, KEY_CANNOT_TRADE, KEY_PATH, KEY_REFUSED, KEY_SHAPE, KEYS_OFF, keyName } from '../server/keys'
import type { Interpretation, PositionsResponse, SetupStatus } from '../shared/types'
import { fakeHttp, type Call } from './fake-http'
import { account, NOW, spotRoutes } from './fixtures'

const ACCESS_CODE = 'margin-test-access-code-4kZ'
const DATA_KEY = 'a1'.repeat(32)
const SHARED = { BINANCE_TESTNET_API_KEY: 'sharedApiKey0000000000000000000000000000', BINANCE_TESTNET_API_SECRET: 'sharedApiSecret000000000000000000000000000' }
const OWN = { apiKey: 'ownApiKeyAbCdEfGhIjKlMnOpQrStUvWxYz0123456789', apiSecret: 'ownApiSecretZyXwVuTsRqPoNmLkJiHgFeDcBa9876543210' }
const OTHER = { apiKey: 'otherApiKey11111111111111111111111111111111', apiSecret: 'otherApiSecret2222222222222222222222222222222' }
const BAD = { apiKey: 'badApiKey333333333333333333333333333333333333', apiSecret: 'badApiSecret44444444444444444444444444444444' }
const NO_TRADE = { apiKey: 'readOnlyKey55555555555555555555555555555555', apiSecret: 'readOnlySecret666666666666666666666666666666' }
const ENV = { ...SHARED, ACCESS_CODE, DATA_ENCRYPTION_KEY: DATA_KEY, BINANCE_SYMBOLS: 'ETHUSDT', VERCEL: '1' }

/** Every secret that must never show up in an answer, a log line or the store in plain text. */
const SECRETS = [SHARED.BINANCE_TESTNET_API_KEY, SHARED.BINANCE_TESTNET_API_SECRET, OWN.apiKey, OWN.apiSecret, OTHER.apiKey, OTHER.apiSecret, BAD.apiSecret, NO_TRADE.apiSecret]

const keyOf = (call: Call): string | undefined => call.headers['X-MBX-APIKEY']

function routes() {
  const base = spotRoutes()
  return {
    ...base,
    'GET testnet.binance.vision/api/v3/account': (c: Call) => {
      if (keyOf(c) === BAD.apiKey) return { status: 401, body: { code: -2015, msg: 'Invalid API-key, IP, or permissions for action.' } }
      if (keyOf(c) === NO_TRADE.apiKey) return { ...account, canTrade: false }
      return account
    },
  }
}

async function setup(env: Record<string, string> = ENV) {
  let clock = NOW
  const http = fakeHttp(routes())
  const store = memoryStore()
  const logs: string[] = []
  let n = 0
  const app = createApp({ store, env, now: () => clock, fetch: http.fetch, openrouter: null, newId: () => `plan${++n}`, log: (line) => logs.push(line) })
  const answers: string[] = []
  async function device() {
    const { secret, deviceId } = (await (await app.request('/api/devices', { method: 'POST' })).json()) as { secret: string; deviceId: string }
    const auth = { Authorization: `Bearer ${secret}` }
    const call = async (path: string, method = 'GET', body?: unknown) => {
      const res = await app.request(path, { method, headers: { ...auth, 'Content-Type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) })
      const text = await res.text()
      answers.push(text)
      return { status: res.status, body: JSON.parse(text) as Record<string, unknown> }
    }
    return { deviceId, call }
  }
  return { app, http, store, logs, answers, device, advance: (ms: number) => (clock += ms) }
}

afterEach(() => vi.restoreAllMocks())

describe('own Binance testnet key: storing it', () => {
  it('checks the key with one signed read, seals it, and answers only its last four characters', async () => {
    const s = await setup()
    const a = await s.device()
    expect(await a.call(KEY_PATH)).toMatchObject({ status: 200, body: { key: null, ready: true, market: 'spot', host: 'testnet.binance.vision' } })
    const saved = await a.call(KEY_PATH, 'PUT', { apiKey: ` ${OWN.apiKey} `, apiSecret: OWN.apiSecret })
    expect(saved).toEqual({ status: 200, body: { ok: true, key: { hint: OWN.apiKey.slice(-4), savedAt: NOW } } })
    // The check was one signed GET /api/v3/account with the new key, and nothing else was sent.
    expect(s.http.calls.map((c) => `${c.method} ${c.url.pathname} ${keyOf(c) === OWN.apiKey ? 'own' : 'other'}`)).toEqual(['GET /api/v3/account own'])
    const raw = await s.store.get<string>(keyName(a.deviceId))
    expect(typeof raw === 'string' && raw.startsWith(SEALED_MARK)).toBe(true)
    expect(raw).not.toContain(OWN.apiSecret)
    expect(raw).not.toContain(OWN.apiKey)
    expect(await a.call(KEY_PATH)).toMatchObject({ body: { key: { hint: OWN.apiKey.slice(-4), savedAt: NOW } } })
  })

  it('refuses a key of the wrong shape, one Binance refuses, and one that cannot trade, and stores none', async () => {
    const s = await setup()
    const a = await s.device()
    expect(await a.call(KEY_PATH, 'PUT', { apiKey: 'short', apiSecret: OWN.apiSecret })).toEqual({ status: 400, body: { ok: false, error: KEY_SHAPE } })
    expect(await a.call(KEY_PATH, 'PUT', { apiKey: OWN.apiKey, apiSecret: OWN.apiKey })).toEqual({ status: 400, body: { ok: false, error: KEY_SHAPE } })
    expect(await a.call(KEY_PATH, 'PUT', { apiKey: '-----BEGIN PRIVATE KEY-----', apiSecret: OWN.apiSecret })).toEqual({ status: 400, body: { ok: false, error: KEY_SHAPE } })
    expect(await a.call(KEY_PATH, 'PUT', BAD)).toEqual({ status: 422, body: { ok: false, error: KEY_REFUSED } })
    expect(await a.call(KEY_PATH, 'PUT', NO_TRADE)).toEqual({ status: 422, body: { ok: false, error: KEY_CANNOT_TRADE } })
    expect(await s.store.list('margin:key:')).toEqual([])
  })

  it('limits keys that do not work, per device', async () => {
    const s = await setup()
    const a = await s.device()
    for (let i = 0; i < 5; i += 1) expect((await a.call(KEY_PATH, 'PUT', BAD)).status).toBe(422)
    expect(await a.call(KEY_PATH, 'PUT', OWN)).toEqual({ status: 429, body: { ok: false, error: TOO_MANY_KEY_TRIES } })
    s.advance(15 * 60_000 + 1)
    expect((await a.call(KEY_PATH, 'PUT', OWN)).status).toBe(200)
  })

  it('keeps no key at all without DATA_ENCRYPTION_KEY, and says so in health', async () => {
    const s = await setup({ ...SHARED, ACCESS_CODE })
    const a = await s.device()
    expect(await a.call(KEY_PATH)).toMatchObject({ body: { key: null, ready: false, problem: KEYS_OFF } })
    expect(await a.call(KEY_PATH, 'PUT', OWN)).toEqual({ status: 503, body: { ok: false, error: KEYS_OFF } })
    expect(s.http.calls).toEqual([])
    expect(await (await s.app.request('/api/health')).json()).toMatchObject({ data: { encrypted: false, ready: false, problem: KEYS_OFF } })
    const sealed = await setup()
    expect(await (await sealed.app.request('/api/health')).json()).toMatchObject({ data: { encrypted: true, ready: true, problem: null } })
  })

  it('a key stored under another DATA_ENCRYPTION_KEY does not open, and is dropped', async () => {
    const store = memoryStore()
    const lines: string[] = []
    await createKeyStore(store, { DATA_ENCRYPTION_KEY: DATA_KEY }).save('dev1', OWN, NOW)
    const rotated = createKeyStore(store, { DATA_ENCRYPTION_KEY: 'b2'.repeat(32) }, (line) => lines.push(line))
    expect(await rotated.get('dev1')).toBeNull()
    expect(await store.get(keyName('dev1'))).toBeNull()
    expect(lines.join('\n')).not.toContain('dev1')
  })
})

describe('own Binance testnet key: trading with it', () => {
  it('a device with its own key needs no access code and trades only its own account', async () => {
    const s = await setup()
    const a = await s.device()
    expect(await a.call('/api/me/positions')).toEqual({ status: 403, body: { ok: false, error: SET_UP_NEEDED } })
    await a.call(KEY_PATH, 'PUT', OWN)
    s.http.calls.length = 0
    const positions = await a.call('/api/me/positions')
    expect(positions.status).toBe(200)
    expect((positions.body as unknown as PositionsResponse).positions.map((p) => p.id)).toEqual(['binance:ETHUSDT'])
    const signed = s.http.calls.filter((c) => c.url.searchParams.has('signature'))
    expect(signed.length).toBeGreaterThan(0)
    expect(signed.every((c) => keyOf(c) === OWN.apiKey)).toBe(true)
    const setupView = (await a.call('/api/me/setup')).body as unknown as SetupStatus
    expect(setupView).toMatchObject({ account: 'own', ownKey: { hint: OWN.apiKey.slice(-4) }, ownKeys: { ready: true }, binance: { configured: true, ok: true } })

    // Close half on the own account: every signed call, the order included, carries the own key.
    s.http.calls.length = 0
    const plan = (await a.call('/api/me/plan', 'POST', { positionId: 'binance:ETHUSDT', intent: { kind: 'close', fraction: 0.5 } })).body as unknown as Interpretation
    expect(plan.kind).toBe('plan')
    if (plan.kind !== 'plan') return
    expect((await a.call('/api/me/orders', 'POST', { planId: plan.plan.id })).status).toBe(200)
    const orders = s.http.calls.filter((c) => c.method === 'POST' && c.url.pathname === '/api/v3/order')
    expect(orders.length).toBeGreaterThan(0)
    expect(s.http.calls.filter((c) => c.url.searchParams.has('signature')).every((c) => keyOf(c) === OWN.apiKey)).toBe(true)
  })

  it('another device cannot use that key: without the code it is refused, with the code it gets the shared account', async () => {
    const s = await setup()
    const a = await s.device()
    const b = await s.device()
    await a.call(KEY_PATH, 'PUT', OWN)
    expect(await b.call('/api/me/positions')).toEqual({ status: 403, body: { ok: false, error: SET_UP_NEEDED } })
    expect((await b.call('/api/me/access', 'POST', { code: ACCESS_CODE })).status).toBe(200)
    s.http.calls.length = 0
    expect((await b.call('/api/me/positions')).status).toBe(200)
    expect(s.http.calls.filter((c) => c.url.searchParams.has('signature')).every((c) => keyOf(c) === SHARED.BINANCE_TESTNET_API_KEY)).toBe(true)
    expect((await b.call('/api/me/setup')).body).toMatchObject({ account: 'shared', ownKey: null })
    // B cannot reach A's card either: cards live per device.
    const planA = (await a.call('/api/me/plan', 'POST', { positionId: 'binance:ETHUSDT', intent: { kind: 'close', fraction: 0.5 } })).body as unknown as Interpretation
    if (planA.kind !== 'plan') throw new Error(planA.kind)
    expect((await b.call('/api/me/orders', 'POST', { planId: planA.plan.id })).status).toBe(404)
  })

  it('an own key wins over the code: an admitted device that adds a key trades its own account', async () => {
    const s = await setup()
    const a = await s.device()
    await a.call('/api/me/access', 'POST', { code: ACCESS_CODE })
    expect((await a.call('/api/me/setup')).body).toMatchObject({ account: 'shared' })
    await a.call(KEY_PATH, 'PUT', OWN)
    s.http.calls.length = 0
    await a.call('/api/me/positions')
    expect(s.http.calls.filter((c) => c.url.searchParams.has('signature')).every((c) => keyOf(c) === OWN.apiKey)).toBe(true)
    expect((await a.call('/api/me/setup')).body).toMatchObject({ account: 'own' })
  })

  it('a card made on one key sends nothing after the key changed', async () => {
    const s = await setup()
    const a = await s.device()
    await a.call(KEY_PATH, 'PUT', OWN)
    const plan = (await a.call('/api/me/plan', 'POST', { positionId: 'binance:ETHUSDT', intent: { kind: 'close', fraction: 0.5 } })).body as unknown as Interpretation
    if (plan.kind !== 'plan') throw new Error(plan.kind)
    // Another key arrives without the route (as a second server instance would see it).
    await createKeyStore(s.store, { DATA_ENCRYPTION_KEY: DATA_KEY }).save(a.deviceId, OTHER, NOW)
    s.http.calls.length = 0
    expect(await a.call('/api/me/orders', 'POST', { planId: plan.plan.id })).toEqual({ status: 409, body: { ok: false, error: KEY_CHANGED } })
    expect(s.http.calls).toEqual([])
  })

  it('saving or removing a key drops the open cards, and Remove brings back the set-up page', async () => {
    const s = await setup()
    const a = await s.device()
    await a.call(KEY_PATH, 'PUT', OWN)
    const plan = (await a.call('/api/me/plan', 'POST', { positionId: 'binance:ETHUSDT', intent: { kind: 'close', fraction: 0.5 } })).body as unknown as Interpretation
    if (plan.kind !== 'plan') throw new Error(plan.kind)
    expect(await a.call(KEY_PATH, 'DELETE')).toEqual({ status: 200, body: { ok: true, key: null } })
    expect(await s.store.list(`plan:${a.deviceId}:`)).toEqual([])
    expect(await s.store.get(keyName(a.deviceId))).toBeNull()
    expect(await a.call('/api/me/positions')).toEqual({ status: 403, body: { ok: false, error: SET_UP_NEEDED } })
    const actions = (await s.store.get<Array<{ result: string }>>(`actions:${a.deviceId}`)) ?? []
    expect(actions.map((x) => x.result).slice(0, 2)).toEqual(['removed', `saved, ends in ${OWN.apiKey.slice(-4)}`])
  })

  it('Forget my data deletes the key too', async () => {
    const s = await setup()
    const a = await s.device()
    await a.call(KEY_PATH, 'PUT', OWN)
    expect((await a.call('/api/me/data', 'DELETE')).status).toBe(200)
    expect(await s.store.get(keyName(a.deviceId))).toBeNull()
    expect(await a.call('/api/me/positions')).toEqual({ status: 403, body: { ok: false, error: SET_UP_NEEDED } })
  })

  it('a locked server stays locked, own key or not', async () => {
    const s = await setup({ ...SHARED, DATA_ENCRYPTION_KEY: DATA_KEY, VERCEL: '1' })
    const a = await s.device()
    await a.call(KEY_PATH, 'PUT', OWN)
    expect(await a.call('/api/me/positions')).toEqual({ status: 503, body: { ok: false, error: ACCESS_LOCKED } })
  })
})

describe('own Binance testnet key: never shown', () => {
  it('no answer, log line or console line holds a key or a secret', async () => {
    const consoleLines: string[] = []
    for (const method of ['log', 'info', 'warn', 'error'] as const) vi.spyOn(console, method).mockImplementation((...args: unknown[]) => void consoleLines.push(args.map(String).join(' ')))
    const s = await setup()
    const a = await s.device()
    await a.call(KEY_PATH, 'PUT', BAD)
    await a.call(KEY_PATH, 'PUT', NO_TRADE)
    await a.call(KEY_PATH, 'PUT', OWN)
    for (const path of [KEY_PATH, '/api/me/setup', '/api/me/positions', '/api/me/actions', '/api/me/settings', '/api/me/access']) await a.call(path)
    const plan = (await a.call('/api/me/plan', 'POST', { positionId: 'binance:ETHUSDT', intent: { kind: 'close', fraction: 0.5 } })).body as unknown as Interpretation
    if (plan.kind === 'plan') await a.call('/api/me/orders', 'POST', { planId: plan.plan.id })
    await a.call(KEY_PATH, 'PUT', OTHER)
    await a.call(KEY_PATH, 'DELETE')
    const seen = [...s.answers, ...s.logs, ...consoleLines, await (await s.app.request('/api/health')).text()].join('\n')
    for (const secret of SECRETS) expect(seen.includes(secret), 'a key in an answer or a log').toBe(false)
    // The actions log names only the last four characters.
    expect(seen).toContain(`ends in ${OWN.apiKey.slice(-4)}`)
    // Nothing sealed is in the store in plain text.
    const rows = JSON.stringify(await s.store.list(''))
    for (const secret of [OWN.apiKey, OWN.apiSecret, OTHER.apiKey, OTHER.apiSecret]) expect(rows.includes(secret)).toBe(false)
  })
})
