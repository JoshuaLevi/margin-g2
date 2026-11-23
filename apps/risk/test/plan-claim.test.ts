// One card, one order: the plan is claimed atomically, also across server instances.
import { describe, expect, it } from 'vitest'
import { memoryStore, supabaseStore } from '@headsup/server/store'
import { createApp } from '../server/app'
import { claimFromEnv, localClaim, supabaseClaim, supabaseTable } from '../server/plan-claim'
import type { ExecResult, Interpretation } from '../shared/types'
import { fakeHttp } from './fake-http'
import { NOW, spotRoutes } from './fixtures'

const SUPABASE_URL = 'https://example-project.supabase.co'
const SERVICE_KEY = 'test-service-role-key-0123456789'
const tick = () => new Promise((resolve) => setTimeout(resolve, 0))

/**
 * A small PostgREST for one kv table, answering like Supabase does. Each call waits a tick first,
 * so two requests interleave the way two server instances would. DELETE with
 * Prefer: return=representation removes and returns the row in one step, like DELETE ... RETURNING.
 */
function fakePostgrest() {
  const rows = new Map<string, unknown>()
  const calls: Array<{ method: string; url: URL; headers: Record<string, string> }> = []
  const fetcher = async (raw: string, init: { method: string; headers: Record<string, string>; body?: string }) => {
    const url = new URL(raw)
    calls.push({ method: init.method, url, headers: init.headers })
    await tick()
    const filter = url.searchParams.get('key') ?? ''
    const reply = (status: number, body: unknown) => ({ ok: status < 300, status, json: async () => structuredClone(body), text: async () => JSON.stringify(body) })
    const matching = (): string[] => {
      if (filter.startsWith('eq.')) return rows.has(filter.slice(3)) ? [filter.slice(3)] : []
      if (filter.startsWith('like.')) {
        const prefix = filter.slice(5).replace(/\*$/, '').replace(/\\([%_])/g, '$1')
        return [...rows.keys()].filter((k) => k.startsWith(prefix))
      }
      return []
    }
    if (init.method === 'GET') return reply(200, matching().map((key) => ({ key, value: rows.get(key) })))
    if (init.method === 'POST') {
      const body = JSON.parse(init.body ?? '{}') as { key: string; value: unknown }
      rows.set(body.key, body.value)
      return reply(201, null)
    }
    if (init.method === 'DELETE') {
      const gone = matching().map((key) => ({ key, value: rows.get(key) }))
      for (const { key } of gone) rows.delete(key)
      return reply(200, init.headers.Prefer === 'return=representation' ? gone : [])
    }
    return reply(405, { message: 'method not allowed' })
  }
  return { rows, calls, fetcher }
}

describe('plan claim', () => {
  it('locally: of two claims at once exactly one gets the plan, across app instances in one process', async () => {
    const store = memoryStore()
    await store.set('plan:d:p1', { id: 'p1' })
    const [a, b] = await Promise.all([localClaim(store)('plan:d:p1'), localClaim(store)('plan:d:p1')])
    expect([a, b].filter((x) => x !== null)).toEqual([{ id: 'p1' }])
    expect(await store.get('plan:d:p1')).toBeNull()
    expect(await localClaim(store)('plan:d:missing')).toBeNull()
  })

  it('on Supabase: one DELETE that returns the row, so of two instances exactly one gets it', async () => {
    const pg = fakePostgrest()
    pg.rows.set('plan:d:p1', { id: 'p1' })
    const one = supabaseClaim(SUPABASE_URL, SERVICE_KEY, 'kv_risk', pg.fetcher)
    const two = supabaseClaim(SUPABASE_URL, SERVICE_KEY, 'kv_risk', pg.fetcher)
    const [a, b] = await Promise.all([one('plan:d:p1'), two('plan:d:p1')])
    expect([a, b].filter((x) => x !== null)).toEqual([{ id: 'p1' }])
    const call = pg.calls[0]!
    expect(call.method).toBe('DELETE')
    expect(`${call.url.origin}${call.url.pathname}`).toBe(`${SUPABASE_URL}/rest/v1/kv_risk`)
    expect(call.url.searchParams.get('key')).toBe('eq.plan:d:p1')
    expect(call.headers).toMatchObject({ Prefer: 'return=representation', apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}` })
  })

  it('a failing store says only its status, never the key', async () => {
    const claim = supabaseClaim(SUPABASE_URL, SERVICE_KEY, 'kv_risk', async () => ({ ok: false, status: 401, json: async () => ({ message: `bad key ${SERVICE_KEY}` }) }))
    const error = await claim('plan:d:p1').catch((e: unknown) => e as Error)
    expect(error).toBeInstanceOf(Error)
    expect((error as Error).message).toBe('store claim failed (401)')
  })

  it('follows the store: Supabase on the same table when deployed, the local lock otherwise', async () => {
    expect(supabaseTable({})).toBe('kv')
    expect(supabaseTable({ SUPABASE_KV_TABLE: ' kv_risk ' })).toBe('kv_risk')
    const pg = fakePostgrest()
    await claimFromEnv({ SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY, SUPABASE_KV_TABLE: 'kv_risk' }, memoryStore(), pg.fetcher)('plan:x')
    expect(pg.calls.map((c) => `${c.method} ${c.url.pathname}`)).toEqual(['DELETE /rest/v1/kv_risk'])
    const store = memoryStore()
    await store.set('plan:y', 1)
    expect(await claimFromEnv({ SUPABASE_URL }, store, pg.fetcher)('plan:y')).toBe(1)
    expect(pg.calls).toHaveLength(1)
  })
})

describe('one card, one order on the real spot path', () => {
  const env = { BINANCE_TESTNET_API_KEY: 'test-api-key-1234567890', BINANCE_TESTNET_API_SECRET: 'test-api-secret-0987654321', BINANCE_MARKET: 'spot' }

  async function twoInstances(storeKind: 'memory' | 'supabase') {
    const http = fakeHttp(spotRoutes())
    const pg = fakePostgrest()
    const shared = storeKind === 'memory' ? memoryStore() : supabaseStore(SUPABASE_URL, SERVICE_KEY, 'kv_risk', pg.fetcher)
    const claim = storeKind === 'memory' ? undefined : supabaseClaim(SUPABASE_URL, SERVICE_KEY, 'kv_risk', pg.fetcher)
    let n = 0
    const make = () => createApp({ store: shared, env, now: () => NOW, fetch: http.fetch, openrouter: null, newId: () => `plan${++n}`, claim })
    const a = make()
    const b = make()
    const { secret } = (await (await a.request('/api/devices', { method: 'POST' })).json()) as { secret: string }
    const headers = { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' }
    const plan = (await (await a.request('/api/me/plan', { method: 'POST', headers, body: JSON.stringify({ positionId: 'binance:ETHUSDT', intent: { kind: 'close', fraction: 0.5 } }) })).json()) as Interpretation
    if (plan.kind !== 'plan') throw new Error(plan.kind)
    const order = (app: typeof a) => app.request('/api/me/orders', { method: 'POST', headers, body: JSON.stringify({ planId: plan.plan.id }) })
    const sales = () => http.calls.filter((c) => c.method === 'POST' && c.url.pathname === '/api/v3/order' && c.url.searchParams.get('type') === 'MARKET')
    return { a, b, order, sales, pg }
  }

  it('a double tap on one instance sends one order; the second tap is told nothing was sent', async () => {
    const s = await twoInstances('memory')
    const [first, second] = await Promise.all([s.order(s.a), s.order(s.a)])
    expect([first.status, second.status].sort()).toEqual([200, 404])
    const refused = first.status === 404 ? first : second
    expect(await refused.json()).toEqual({ ok: false, error: 'That confirm card expired or was already used. Nothing was sent.' })
    expect(s.sales()).toHaveLength(1)
  })

  it('two instances on one local store send one order', async () => {
    const s = await twoInstances('memory')
    const statuses = (await Promise.all([s.order(s.a), s.order(s.b)])).map((r) => r.status)
    expect(statuses.sort()).toEqual([200, 404])
    expect(s.sales()).toHaveLength(1)
  })

  it('two instances on Supabase send one order: the plan leaves the table in a single DELETE ... RETURNING', async () => {
    const s = await twoInstances('supabase')
    const answers = await Promise.all([s.order(s.a), s.order(s.b)])
    expect(answers.map((r) => r.status).sort()).toEqual([200, 404])
    const won = answers.find((r) => r.status === 200)!
    expect(((await won.json()) as { result: ExecResult }).result).toMatchObject({ kind: 'filled', quantity: '1.0000' })
    expect(s.sales()).toHaveLength(1)
    const claims = s.pg.calls.filter((c) => c.method === 'DELETE' && c.headers.Prefer === 'return=representation')
    expect(claims).toHaveLength(2)
    expect([...s.pg.rows.keys()].filter((k) => k.startsWith('plan:'))).toEqual([])
  })

  it('a card left unanswered does not stay in the store: the next command clears it', async () => {
    const s = await twoInstances('supabase')
    const { secret, deviceId } = (await (await s.a.request('/api/devices', { method: 'POST' })).json()) as { secret: string; deviceId: string }
    const headers = { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' }
    const ask = () => s.a.request('/api/me/plan', { method: 'POST', headers, body: JSON.stringify({ positionId: 'binance:ETHUSDT', intent: { kind: 'close', fraction: 0.25 } }) })
    const plans = () => [...s.pg.rows.keys()].filter((k) => k.startsWith(`plan:${deviceId}:`))
    await ask()
    const [old] = plans()
    // The app closed mid-card: nobody said Yes or No, and the card ran out.
    s.pg.rows.set(old!, { ...(s.pg.rows.get(old!) as object), expiresAt: NOW - 1 })
    await ask()
    expect(plans()).toHaveLength(1)
    expect(plans()).not.toContain(old)
  })
})
