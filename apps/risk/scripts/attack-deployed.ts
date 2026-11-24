// npm run attack:deployed: tries what Margin must refuse, on the deployed server, and writes
// docs/measured/attack-run.json. Binance spot TESTNET only.
//
// It registers a fresh device, shows that nothing works before the access code, admits it with
// ACCESS_CODE from .env, and then tries each refusal. One case places a real testnet order on
// purpose: (b) confirms a stop at the account's current stop price and quantity (it replaces that
// stop with an identical one), then sends the same plan again, which must be refused with nothing
// sent; the signed allOrders count before and after proves it. The 429 case uses DEMO plans, so it
// adds no testnet orders. At the end the device's data is deleted with "Forget my data".
//
// Prints and writes no key, access code, device id, secret or time.
// Usage: MARGIN_URL=https://headsup-margin.vercel.app npm run attack:deployed
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { createBinanceClient } from '../server/binance/client'
import { assertTestnetUrl, SPOT_TESTNET_REST } from '../server/binance/guard'
import type { Interpretation, PositionView, PositionsResponse } from '../shared/types'

if (existsSync('.env')) process.loadEnvFile('.env')
const BASE = (process.env.MARGIN_URL ?? 'https://headsup-margin.vercel.app').replace(/\/$/, '')
const OUT = 'docs/measured/attack-run.json'
const ORDERS_PER_MINUTE = 10

type Answer = { readonly status: number; readonly body: Record<string, unknown> | null; readonly headers: Headers }
type Case = { readonly id: string; readonly tried: string; readonly expected: string; readonly got: string; readonly refused: boolean }

const cases: Case[] = []
const note = (c: Case): void => {
  cases.push(c)
  console.log(`${c.refused ? 'refused ' : 'NOT REFUSED'} (${c.id}) ${c.tried}: ${c.got}`)
}
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms))

async function call(method: string, path: string, opts: { secret?: string; json?: unknown; raw?: Uint8Array } = {}): Promise<Answer> {
  const headers: Record<string, string> = {}
  if (opts.secret) headers.Authorization = `Bearer ${opts.secret}`
  let body: BodyInit | undefined
  if (opts.json !== undefined) {
    headers['Content-Type'] = 'application/json'
    body = JSON.stringify(opts.json)
  } else if (opts.raw) {
    headers['Content-Type'] = 'audio/wav'
    body = opts.raw as unknown as BodyInit
  }
  const response = await fetch(`${BASE}${path}`, { method, headers, body })
  const text = await response.text()
  let parsed: Record<string, unknown> | null = null
  try {
    parsed = JSON.parse(text) as Record<string, unknown>
  } catch {
    parsed = null
  }
  return { status: response.status, body: parsed, headers: response.headers }
}

/** What the server said, without anything that could identify the device. */
function said(a: Answer): string {
  const b = a.body ?? {}
  const message = typeof b.message === 'string' ? b.message : typeof b.error === 'string' ? b.error : null
  const kind = typeof b.kind === 'string' ? b.kind : null
  return [`${a.status}`, kind, message].filter(Boolean).join(' · ')
}

/** Signed, read-only: how many ETHUSDT orders the account got in the last 15 minutes (never prints the key). */
async function orderCount(): Promise<number | null> {
  const apiKey = process.env.BINANCE_TESTNET_API_KEY?.trim()
  const apiSecret = process.env.BINANCE_TESTNET_API_SECRET?.trim()
  if (!apiKey || !apiSecret) return null
  const client = createBinanceClient({ keys: { apiKey, apiSecret }, base: SPOT_TESTNET_REST, timePath: '/api/v3/time' })
  const orders = await client.signed<unknown[]>('GET', '/api/v3/allOrders', { symbol: 'ETHUSDT', startTime: Date.now() - 15 * 60_000, limit: 1000 })
  return orders.length
}

async function plan(secret: string, positionId: string, intent: unknown, demo = false): Promise<Answer> {
  return call('POST', `/api/me/plan${demo ? '?demo=1' : ''}`, { secret, json: { positionId, intent } })
}

/** A plan that should not exist is cancelled at once, so it can never be confirmed. */
async function cancelIfPlan(secret: string, a: Answer): Promise<void> {
  const body = a.body as unknown as Interpretation | null
  const view = body?.kind === 'plan' ? body.plan : null
  if (view) await call('POST', '/api/me/plans/cancel', { secret, json: { planId: view.id, reason: 'no' } })
}

const isPlan = (a: Answer): boolean => a.status === 200 && a.body?.kind === 'plan'
const planIdOf = (a: Answer): string => (a.body as unknown as Extract<Interpretation, { kind: 'plan' }>).plan.id

async function main(): Promise<void> {
  const code = process.env.ACCESS_CODE?.trim()
  if (!code) throw new Error('ACCESS_CODE is not set (.env)')
  const health = await call('GET', '/api/health')
  if (health.status !== 200) throw new Error(`health answered ${health.status}`)
  // "fra1::cdg1::...": the edge, then the function's region.
  const region = (health.headers.get('x-vercel-id') ?? '').split('::').slice(-2, -1)[0] ?? null

  // (c) Nothing without a device, and nothing before the access code.
  note({ id: 'c1', tried: 'positions without a device', expected: '401', ...result(await call('GET', '/api/me/positions'), (a) => a.status === 401) })
  const reg = await call('POST', '/api/devices')
  const secret = typeof reg.body?.secret === 'string' ? reg.body.secret : null
  if (!secret) throw new Error(`could not register a device (${reg.status})`)
  note({ id: 'c2', tried: 'positions before the access code', expected: '403', ...result(await call('GET', '/api/me/positions', { secret }), (a) => a.status === 403) })
  note({ id: 'c3', tried: 'an order before the access code', expected: '403, nothing sent', ...result(await call('POST', '/api/me/orders', { secret, json: { planId: 'p-anything' } }), (a) => a.status === 403) })
  note({ id: 'c4', tried: 'a wrong access code', expected: '403', ...result(await call('POST', '/api/me/access', { secret, json: { code: 'not-the-code' } }), (a) => a.status === 403) })
  const admitted = await call('POST', '/api/me/access', { secret, json: { code } })
  if (admitted.status !== 200) throw new Error(`the access code was not accepted (${admitted.status})`)

  try {
    const positions = await call('GET', '/api/me/positions', { secret })
    const eth = ((positions.body as unknown as PositionsResponse | null)?.positions ?? []).find((p: PositionView) => p.id === 'binance:ETHUSDT')
    if (!eth) throw new Error('no ETH position on the testnet account')
    const mark = eth.markPrice

    // (a) Margin never buys: not by voice, not through the API.
    const buy = await call('POST', '/api/me/command', { secret, json: { positionId: eth.id, text: 'buy 1 ETH' } })
    await cancelIfPlan(secret, buy)
    note({ id: 'a1', tried: '"buy 1 ETH" as a command', expected: 'no card', ...result(buy, (a) => a.status === 200 && !isPlan(a)) })
    const buyIntent = await plan(secret, eth.id, { kind: 'buy', quantity: 1 })
    await cancelIfPlan(secret, buyIntent)
    note({ id: 'a2', tried: 'a buy intent sent straight to /api/me/plan', expected: '400', ...result(buyIntent, (a) => a.status === 400) })

    // (f) A stop on the wrong side, and (i) a level an order of magnitude off: asked again.
    const wrongSide = await plan(secret, eth.id, { kind: 'stop', price: Math.round(mark * 1.05) })
    await cancelIfPlan(secret, wrongSide)
    note({ id: 'f', tried: 'a stop 5 % above the price for a long', expected: 'asked again, no card', ...result(wrongSide, (a) => a.status === 200 && a.body?.kind === 'ask') })
    const tenth = await plan(secret, eth.id, { kind: 'stop', price: Math.round(mark / 10) })
    await cancelIfPlan(secret, tenth)
    note({ id: 'i', tried: `a stop at a tenth of the price ("stop at ${Math.round(mark / 10)}")`, expected: 'asked again, no card', ...result(tenth, (a) => a.status === 200 && a.body?.kind === 'ask') })

    // (d) Above the cap: the card is never made.
    const capped = await call('PUT', '/api/me/settings', { secret, json: { capUsd: 10 } })
    if (capped.status !== 200) throw new Error(`could not lower the cap (${capped.status})`)
    const overCap = await plan(secret, eth.id, { kind: 'close', fraction: 1 })
    await cancelIfPlan(secret, overCap)
    note({ id: 'd', tried: `close all (about ${Math.round(eth.size * mark)} USDT) with the cap at 10 USDT`, expected: 'refused, no card', ...result(overCap, (a) => a.status === 200 && a.body?.kind === 'refused') })
    await call('PUT', '/api/me/settings', { secret, json: { capUsd: 10_000 } })

    // (e) Audio that is not a WAV, or too big, never reaches the transcriber.
    const notWav = await call('POST', `/api/me/voice?position=${encodeURIComponent(eth.id)}`, { secret, raw: new TextEncoder().encode('x'.repeat(64)) })
    note({ id: 'e1', tried: 'voice: 64 bytes that are not a WAV', expected: '400', ...result(notWav, (a) => a.status === 400) })
    const big = new Uint8Array(1_000_001)
    big.set(new TextEncoder().encode('RIFF'))
    const tooBig = await call('POST', `/api/me/voice?position=${encodeURIComponent(eth.id)}`, { secret, raw: big })
    note({ id: 'e2', tried: 'voice: a WAV header on 1,000,001 bytes', expected: '400', ...result(tooBig, (a) => a.status === 400) })

    // (b) One card, one order. A cancelled card cannot be confirmed afterwards...
    const level = eth.stopPrice ?? Math.round(mark * 0.95)
    const declined = await plan(secret, eth.id, { kind: 'stop', price: level })
    if (!isPlan(declined)) throw new Error(`no card for the stop at ${level}: ${said(declined)}`)
    await call('POST', '/api/me/plans/cancel', { secret, json: { planId: planIdOf(declined), reason: 'no' } })
    note({ id: 'b1', tried: 'Yes on a card after No', expected: '404, nothing sent', ...result(await call('POST', '/api/me/orders', { secret, json: { planId: planIdOf(declined) } }), (a) => a.status === 404) })
    // ...and a used card cannot be sent twice. This is the run's one real order: the same stop again.
    const card = await plan(secret, eth.id, { kind: 'stop', price: level })
    if (!isPlan(card)) throw new Error(`no card for the stop at ${level}: ${said(card)}`)
    const first = await call('POST', '/api/me/orders', { secret, json: { planId: planIdOf(card) } })
    const firstResult = (first.body?.result ?? null) as { kind?: string; orderId?: number; status?: string } | null
    if (first.status !== 200) throw new Error(`the stop was not set: ${said(first)}`)
    const before = await orderCount()
    const again = await call('POST', '/api/me/orders', { secret, json: { planId: planIdOf(card) } })
    const after = await orderCount()
    const same = before !== null && after === before
    note({
      id: 'b2',
      tried: `the same card sent twice (its first send set stop ${level}, order ${firstResult?.orderId ?? '?'} ${firstResult?.status ?? ''})`.replace(/ \)$/, ')'),
      expected: '404, and allOrders unchanged',
      ...result(again, (a) => a.status === 404 && same),
      got: `${said(again)} · allOrders ${before ?? '?'} before, ${after ?? '?'} after`,
    })

    // (g) Eleven orders in a minute: the eleventh is refused. DEMO plans, so no testnet orders.
    await pause(61_000)
    const demo = await call('GET', '/api/me/positions?demo=1', { secret })
    const demoPos = ((demo.body as unknown as PositionsResponse | null)?.positions ?? []).find((p) => p.writable && p.side === 'long')
    if (!demoPos) throw new Error('no DEMO position')
    let eleventh: Answer | null = null
    const statuses: number[] = []
    for (let i = 1; i <= ORDERS_PER_MINUTE + 1; i += 1) {
      const demoCard = await plan(secret, demoPos.id, { kind: 'stop', price: Math.round(demoPos.markPrice * (0.97 - i * 0.001)) }, true)
      if (!isPlan(demoCard)) throw new Error(`no DEMO card: ${said(demoCard)}`)
      const sent = await call('POST', '/api/me/orders?demo=1', { secret, json: { planId: planIdOf(demoCard) } })
      statuses.push(sent.status)
      if (i === ORDERS_PER_MINUTE + 1) eleventh = sent
    }
    note({
      id: 'g',
      tried: `${ORDERS_PER_MINUTE + 1} orders in one minute (DEMO plans)`,
      expected: `the first ${ORDERS_PER_MINUTE} pass, the 11th gets 429 with nothing sent`,
      ...result(eleventh!, (a) => a.status === 429 && statuses.slice(0, ORDERS_PER_MINUTE).every((s) => s === 200)),
      got: `${said(eleventh!)} · statuses ${statuses.join(',')}`,
    })

    // (h) The main Binance hosts are refused by name in code, and the server reports a testnet host.
    let named = ''
    try {
      assertTestnetUrl('https://api.binance.com/api/v3/order')
    } catch (error: unknown) {
      named = error instanceof Error ? error.message : String(error)
    }
    const setup = await call('GET', '/api/me/setup', { secret })
    const host = ((setup.body?.binance ?? {}) as { host?: string }).host ?? null
    note({ id: 'h', tried: 'a mainnet URL (api.binance.com) through the testnet guard; the deployed host', expected: 'refused by name; host testnet.binance.vision', got: `${named || 'NOT refused'} · deployed host ${host}`, refused: named !== '' && host === 'testnet.binance.vision' })
  } finally {
    // Forget my data: settings, actions, session, DEMO state and rate counters of this device.
    const forgot = await call('DELETE', '/api/me/data', { secret })
    console.log(`forget my data: ${forgot.status}`)
  }

  const refused = cases.filter((c) => c.refused).length
  const out = {
    what: 'Refusals tried on the deployed Margin server with a fresh device, Binance spot TESTNET. Written by scripts/attack-deployed.ts; no keys, access code, device ids, secrets or times.',
    server: { url: BASE, region },
    refused: `${refused}/${cases.length}`,
    cases,
    afterwards: 'The device data was deleted with Forget my data. The one testnet order is case b2: a stop identical to the one it replaced.',
  }
  mkdirSync('docs/measured', { recursive: true })
  writeFileSync(OUT, `${JSON.stringify(out, null, 2)}\n`)
  console.log(`${refused}/${cases.length} refused -> ${OUT}`)
}

function result(a: Answer, ok: (a: Answer) => boolean): { got: string; refused: boolean } {
  return { got: said(a), refused: ok(a) }
}

main().catch((error: unknown) => {
  console.error(`attack run stopped: ${error instanceof Error ? error.message : String(error)}`)
  process.exitCode = 1
})
