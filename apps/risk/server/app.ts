// Margin backend: one Hono app, run locally by server/dev.ts and on Vercel by server/vercel-entry.ts.
// Keys stay here. The glasses ask for positions, send a command (voice, text or a menu
// action), get a confirm card back, and only a Yes on the lens executes the stored plan.
import { Hono, type Context } from 'hono'
import { ACCESS_NEEDED, accessRoutes, createAccessGate, limitNewDevices } from '@headsup/server/access'
import { glassesCors, jsonError, requireDevice } from '@headsup/server/http'
import { NOTHING_HEARD, type OpenRouter } from '@headsup/server/openrouter'
import { createPairing, randomToken } from '@headsup/server/pairing'
import type { Store } from '@headsup/server/store'
import { APP_NAME } from '../shared/brand'
import { describeIntent, validIntent, type Parsed } from '../shared/commands'
import { formatGlancePrice, formatQty } from '../shared/format'
import type { ExecResult, Interpretation, PositionView, PositionsResponse, ProtectionResult, SetupStatus, SourceStatus } from '../shared/types'
import { BinanceError, createBinanceClient, defaultFetch, type BinanceKeys, type HttpFetch } from './binance/client'
import { createFuturesVenue } from './binance/futures'
import { FUTURES_TESTNET_REST, futuresHost, NotTestnetError, SPOT_TESTNET_REST } from './binance/guard'
import { createSpotVenue, DEFAULT_SYMBOLS } from './binance/spot'
import { createDemoVenue, resetDemo } from './demo'
import { createHyperliquidVenue, isAddress } from './hyperliquid'
import { createMarginAi } from './ai'
import { interpret } from './interpret'
import { claimFromEnv, type ClaimPlan } from './plan-claim'
import { homeHtml } from './home'
import { privacyHtml } from './privacy'
import { supportHtml } from './support'
import { planFor, recheck, type StoredPlan } from './planner'
import { sessionPnl, loadSession, saveSession, startSession } from './session'
import { applySettings, capMaxFromEnv, loadSettings, logAction, recentActions, saveSettings } from './settings'
import { toView, type Venue, type VenuePosition } from './venues'
import { NO_ACCOUNT, ownVenues, type Account } from './accounts'
import { requireAccessOrKey, type GateVars } from './gate'
import { keyRoutes } from './key-routes'
import { createKeyStore, keyName, viewOf, type KeyStore } from './keys'
import { AI_CALLS_PER_DAY, budgeted, createAiBudget, DAILY_VOICE_LIMIT, DEVICE_AI_CALLS_PER_DAY, limitFromEnv } from './limits'

type Vars = GateVars

/** A confirm card's plan, with the account it was made on ('shared', or an own key's fingerprint). */
type BoundPlan = StoredPlan & { readonly account?: string | null }

export const KEY_CHANGED = 'Your Binance key changed since this card. Nothing was sent.'

export interface ServerDeps {
  readonly store: Store
  readonly env: Readonly<Record<string, string | undefined>>
  readonly now: () => number
  /** Binance and Hyperliquid HTTP; tests pass a fake. */
  readonly fetch?: HttpFetch
  /** Tests pass a fake; null means voice is off. Default: from OPENROUTER_API_KEY. */
  readonly openrouter?: OpenRouter | null
  readonly newId?: () => string
  /** Takes a plan out of the store atomically. Default: Supabase DELETE ... RETURNING when deployed, a process lock locally. */
  readonly claim?: ClaimPlan
  /** Wearers' own Binance keys, sealed. Default: from DATA_ENCRYPTION_KEY. */
  readonly keys?: KeyStore
  /** Server log lines (never a key or a device id). Default: console.warn. */
  readonly log?: (message: string) => void
}

const MAX_AUDIO_BYTES = 1_000_000
const ORDERS_PER_MINUTE = 10
const COMMANDS_PER_MINUTE = 30
/** The context sent with every transcript request (also used by scripts/record-voice-eval.ts). */
export const TRANSCRIBE_HINT = 'Short trading commands such as "close half", "close all", "stop at 58,500", "take profit at 64,000". Write numbers as digits.'

/** "; stop 57000 set again on 0.25" for the actions log, so the phone page shows what protects the rest. */
export function protectionLog(protection: readonly ProtectionResult[]): string {
  return protection.map((p) => `; ${p.kind === 'stop' ? 'stop' : 'take profit'} ${formatGlancePrice(p.stopPrice)} ${p.ok ? `set again on ${formatQty(p.quantity)}` : 'NOT set again'}`).join('')
}

/** The actions log line for an order, in the lens's number style (the phone page shows it as is). */
export function resultLog(result: ExecResult): string {
  if (result.kind === 'set') return `set at ${formatGlancePrice(result.stopPrice)}`
  return `filled ${formatQty(result.quantity)} ${result.symbol} at ${formatGlancePrice(result.avgPrice)}${protectionLog(result.protection)}`
}

export function parseSymbols(raw: string | undefined): string[] {
  const list = (raw ?? '').split(',').map((s) => s.trim().toUpperCase()).filter((s) => /^[A-Z0-9]{5,20}$/.test(s))
  return list.length > 0 ? list : [...DEFAULT_SYMBOLS]
}

export type BinanceMarket = 'futures' | 'spot'

/**
 * BINANCE_MARKET: "spot" (default: the spot testnet, GitHub login, works from the Netherlands) or
 * "futures" (the USD-M futures testnet, where Binance serves your country: leverage and liquidation).
 */
export function binanceMarket(raw: string | undefined): BinanceMarket {
  return (raw ?? '').trim().toLowerCase() === 'futures' ? 'futures' : 'spot'
}

/** The testnet REST origin for this configuration. Both choices are testnets; nothing else exists. */
export function binanceBase(env: ServerDeps['env']): string {
  return binanceMarket(env.BINANCE_MARKET) === 'spot' ? SPOT_TESTNET_REST : FUTURES_TESTNET_REST[futuresHost(env.BINANCE_FUTURES_HOST)]
}

/**
 * ENABLE_HYPERLIQUID: the read-only Hyperliquid venue, off unless set to 1, true, on or yes.
 * Margin is a Binance spot testnet app; the Hyperliquid code stays, tested, for later.
 */
export function hyperliquidEnabled(env: ServerDeps['env']): boolean {
  return ['1', 'true', 'on', 'yes'].includes((env.ENABLE_HYPERLIQUID ?? '').trim().toLowerCase())
}

export function createBinanceVenue(env: ServerDeps['env'], keys: BinanceKeys, http: HttpFetch, now: () => number): Venue {
  const market = binanceMarket(env.BINANCE_MARKET)
  const client = createBinanceClient({ keys, base: binanceBase(env), timePath: market === 'spot' ? '/api/v3/time' : '/fapi/v1/time', fetch: http, now })
  return market === 'spot' ? createSpotVenue({ client, symbols: parseSymbols(env.BINANCE_SYMBOLS), now }) : createFuturesVenue({ client, now })
}

export function createApp(deps: ServerDeps) {
  const { store, env, now } = deps
  const http = deps.fetch ?? defaultFetch
  const pairing = createPairing(store)
  const newId = deps.newId ?? (() => randomToken(8))
  const extraOrigins = (env.ALLOWED_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean)
  const capMax = capMaxFromEnv(env.RISK_MAX_ORDER_USD)
  const symbols = parseSymbols(env.BINANCE_SYMBOLS)
  const apiKey = env.BINANCE_TESTNET_API_KEY?.trim()
  const apiSecret = env.BINANCE_TESTNET_API_SECRET?.trim()
  const market = binanceMarket(env.BINANCE_MARKET)
  const withHyperliquid = hyperliquidEnabled(env)
  const binance: Venue | null = apiKey && apiSecret ? createBinanceVenue(env, { apiKey, apiSecret }, http, now) : null
  const orKey = env.OPENROUTER_API_KEY?.trim()
  const ai: OpenRouter | null = deps.openrouter !== undefined ? deps.openrouter : orKey ? createMarginAi(orKey) : null

  const claim = deps.claim ?? claimFromEnv(env, store)
  const gate = createAccessGate(store, env, now)
  const keys = deps.keys ?? createKeyStore(store, env, deps.log ?? ((message) => console.warn(`[margin] ${message}`)))
  const own = ownVenues((k) => createBinanceVenue(env, k, http, now))
  const budget = createAiBudget(store, now, { perDevice: limitFromEnv(env.MARGIN_DEVICE_DAILY_AI_CALLS, DEVICE_AI_CALLS_PER_DAY), perDay: limitFromEnv(env.MARGIN_DAILY_AI_CALLS, AI_CALLS_PER_DAY) })
  const isDemo = (c: Context): boolean => c.req.query('demo') === '1'
  const app = new Hono<{ Variables: Vars }>()
  app.use('*', glassesCors(extraOrigins))
  // data: whether own keys can be kept (sealed with DATA_ENCRYPTION_KEY); the shared account works either way.
  app.get('/api/health', (c) => c.json({ ok: true, app: 'margin', name: APP_NAME, access: gate.health(), data: { encrypted: keys.ready, ready: keys.ready, problem: keys.problem } }))
  app.post('/api/devices', limitNewDevices(store, now), async (c) => c.json(await pairing.register(now())))
  // What Margin stores and the safety rules, readable by anyone before they connect.
  const privacy = privacyHtml({ hyperliquid: withHyperliquid })
  app.get('/privacy', (c) => {
    c.header('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'")
    c.header('X-Content-Type-Options', 'nosniff')
    return c.html(privacy)
  })
  // What Margin is, for anyone who opens the server's address. Only "/": other paths stay JSON 404.
  const home = homeHtml({ readmeUrl: env.MARGIN_README_URL, supportUrl: env.MARGIN_SUPPORT_URL, videoUrl: env.MARGIN_SETUP_VIDEO_URL })
  app.get('/', (c) => {
    c.header('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'")
    c.header('X-Content-Type-Options', 'nosniff')
    return c.html(home)
  })
  // Help for wearers: the public issue tracker (MARGIN_SUPPORT_URL) and the questions that come up.
  const support = supportHtml({ supportUrl: env.MARGIN_SUPPORT_URL })
  app.get('/support', (c) => {
    c.header('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'")
    c.header('X-Content-Type-Options', 'nosniff')
    return c.html(support)
  })
  app.use('/api/me/*', requireDevice(pairing))
  // Keys and user data need an admitted device, or a device with its own Binance key. DEMO
  // (?demo=1) also runs without either, on the made-up venue only: such a request is marked 'demo'
  // and never reaches Binance, Hyperliquid or OpenRouter.
  app.use('/api/me/*', requireAccessOrKey(gate, keys, { demo: isDemo }))
  app.route('/', accessRoutes(gate))
  app.route('/', keyRoutes({ keys, store, now, fetch: http, base: binanceBase(env), market, changed: keyChanged }))
  app.get('/api/me/status', (c) => c.json({ ok: true, device: c.get('device').id }))

  const deviceOf = (c: Context<{ Variables: Vars }>): string => c.get('device').id
  /** False for a DEMO request from a device without the access code or a key of its own. */
  const trusted = (c: Context<{ Variables: Vars }>): boolean => c.get('access') !== 'demo'

  /** The device's own key wins; else the shared account, for a device admitted with the code. */
  function accountOf(c: Context<{ Variables: Vars }>): Account {
    const key = c.get('ownKey')
    if (key) return { kind: 'own', ...own.get(key) }
    const access = c.get('access')
    return binance && (access === 'open' || access === 'admitted') ? { kind: 'shared', ref: 'shared', venue: binance } : NO_ACCOUNT
  }

  /** OpenRouter for this device, inside its daily budget; null when voice is off or for DEMO. */
  const aiFor = (c: Context<{ Variables: Vars }>): OpenRouter | null => (ai && trusted(c) ? budgeted(ai, () => budget.take(deviceOf(c))) : null)

  /** A key saved or removed: start a new session (the account changed) and drop its open cards. */
  async function keyChanged(deviceId: string, previous: BinanceKeys | null, saved: { hint: string } | null): Promise<void> {
    if (previous) own.forget(previous)
    await startSession(store, deviceId, now())
    for (const { key } of await store.list(`plan:${deviceId}:`)) await store.delete(key)
    await logAction(store, deviceId, { at: now(), source: 'phone', text: 'Binance testnet key', result: saved ? `saved, ends in ${saved.hint}` : 'removed' })
  }

  async function hlAddress(deviceId: string): Promise<{ address: string | null; from: 'phone' | 'env' | null }> {
    const settings = await loadSettings(store, deviceId, capMax)
    if (settings.hlAddress) return { address: settings.hlAddress, from: 'phone' }
    const fromEnv = env.HYPERLIQUID_ADDRESS?.trim()
    return isAddress(fromEnv) ? { address: fromEnv, from: 'env' } : { address: null, from: null }
  }

  /** The venues this request can see, plus statuses for the ones that are not set up. */
  async function venuesFor(deviceId: string, demo: boolean, account: Account): Promise<{ venues: Venue[]; missing: SourceStatus[] }> {
    if (demo) return { venues: [createDemoVenue(store, deviceId, now, { hyperliquid: withHyperliquid })], missing: [] }
    const venues: Venue[] = []
    const missing: SourceStatus[] = []
    if (account.venue) venues.push(account.venue)
    else missing.push({ venue: 'binance', label: 'Binance TESTNET', configured: false, ok: false, message: keys.ready ? `Add your Binance ${market} testnet key on the phone page` : `Add the Binance ${market} testnet keys on the server (SETUP.md)` })
    if (!withHyperliquid) return { venues, missing }
    const { address } = await hlAddress(deviceId)
    if (address) venues.push(createHyperliquidVenue({ address, fetch: http, now }))
    else missing.push({ venue: 'hyperliquid', label: 'Hyperliquid', configured: false, ok: false, message: 'Add a Hyperliquid address on the phone page' })
    return { venues, missing }
  }

  async function collect(deviceId: string, demo: boolean, account: Account): Promise<{ positions: VenuePosition[]; sources: SourceStatus[] }> {
    const { venues, missing } = await venuesFor(deviceId, demo, account)
    const snaps = await Promise.all(venues.map((v) => v.snapshot()))
    return { positions: snaps.flatMap((s) => s.positions), sources: [...snaps.map((s) => s.status), ...missing] }
  }

  /**
   * The hero P&L. Futures and Hyperliquid: against the entry, as the exchange reports it. Spot:
   * since this session first saw the position, with your own fills for what you sold or bought.
   */
  async function withPnl(deviceId: string, positions: readonly VenuePosition[]): Promise<PositionView[]> {
    const at = now()
    const session = await loadSession(store, deviceId, at)
    const baseline = { ...session.baseline }
    let changed = false
    const views = positions.map((p) => {
      if (p.marginMode !== 'spot') return toView(p, { pnl: p.pnl, pnlPct: p.pnlPct, pnlBasis: p.pnl === null ? null : 'entry' })
      const base = baseline[p.id]
      const since = base ? sessionPnl(base, p.fills ?? [], p.size, p.markPrice) : null
      if (since) return toView(p, { pnl: since.pnl, pnlPct: since.pct, pnlBasis: 'session' })
      // First sight in this session, or the holding moved without fills: start counting from here.
      baseline[p.id] = { mark: p.markPrice, size: p.size, at }
      changed = true
      return toView(p, { pnl: 0, pnlPct: 0, pnlBasis: 'session' })
    })
    if (changed) await saveSession(store, deviceId, { ...session, baseline })
    return views
  }

  async function rateLimited(key: string, limit: number): Promise<boolean> {
    const at = now()
    const recent = ((await store.get<number[]>(key)) ?? []).filter((t) => at - t < 60_000)
    if (recent.length >= limit) return true
    await store.set(key, [...recent, at])
    return false
  }

  app.get('/api/me/positions', async (c) => {
    const deviceId = deviceOf(c)
    const demo = isDemo(c)
    const [{ positions, sources }, settings] = await Promise.all([collect(deviceId, demo, accountOf(c)), loadSettings(store, deviceId, capMax)])
    const body: PositionsResponse = { positions: await withPnl(deviceId, positions), sources, settings, demo, serverTime: now() }
    return c.json(body)
  })

  app.post('/api/me/session', async (c) => {
    const deviceId = deviceOf(c)
    const session = await startSession(store, deviceId, now())
    if (isDemo(c)) await resetDemo(store, deviceId, now())
    return c.json({ ok: true, startedAt: session.startedAt })
  })

  app.get('/api/me/settings', async (c) => c.json({ ok: true, settings: await loadSettings(store, deviceOf(c), capMax), capMaxUsd: capMax }))
  app.put('/api/me/settings', async (c) => {
    const deviceId = deviceOf(c)
    const result = applySettings(await loadSettings(store, deviceId, capMax), await c.req.json().catch(() => null), capMax)
    if (!result.ok) return jsonError(c, 422, result.error)
    await saveSettings(store, deviceId, result.settings)
    return c.json({ ok: true, settings: result.settings })
  })

  app.get('/api/me/actions', async (c) => c.json({ ok: true, actions: await recentActions(store, deviceOf(c)) }))

  /** Forget my data: everything Margin keeps for this device (privacy page), in one go. */
  app.delete('/api/me/data', async (c) => {
    const deviceId = deviceOf(c)
    const kept = [`settings:${deviceId}`, `actions:${deviceId}`, `session:${deviceId}`, `demo:${deviceId}`, `rate:cmd:${deviceId}`, `rate:orders:${deviceId}`, keyName(deviceId)]
    const plans = (await store.list(`plan:${deviceId}:`)).map((row) => row.key)
    for (const key of [...kept, ...plans]) await store.delete(key)
    const ownKey = c.get('ownKey')
    if (ownKey) own.forget(ownKey)
    return c.json({ ok: true, deleted: kept.length + plans.length })
  })

  app.get('/api/me/setup', async (c) => {
    const deviceId = deviceOf(c)
    const settings = await loadSettings(store, deviceId, capMax)
    // Without the access code: no live check and not the server's own address, only this device's setting.
    const live = trusted(c)
    const account = accountOf(c)
    const ownKey = c.get('ownKey')
    const hl = !withHyperliquid ? { address: null, from: null } : live ? await hlAddress(deviceId) : { address: settings.hlAddress, from: settings.hlAddress ? ('phone' as const) : null }
    const [binanceSnap, hlSnap] = await Promise.all([
      account.venue && live ? account.venue.snapshot() : Promise.resolve(null),
      withHyperliquid && hl.address && live ? createHyperliquidVenue({ address: hl.address, fetch: http, now }).snapshot() : Promise.resolve(null),
    ])
    const body: SetupStatus = {
      binance: { configured: account.venue !== null, market, ok: binanceSnap ? binanceSnap.status.ok : null, message: binanceSnap?.status.message ?? null, host: new URL(binanceBase(env)).host },
      account: account.kind,
      ownKey: ownKey ? viewOf(ownKey) : null,
      ownKeys: { ready: keys.ready, problem: keys.problem },
      // null: the Hyperliquid venue is off (ENABLE_HYPERLIQUID), and the phone page leaves it out.
      hyperliquid: withHyperliquid ? { address: hl.address, from: hl.from, ok: hlSnap ? hlSnap.status.ok : null, message: hlSnap?.status.message ?? null } : null,
      openrouter: { configured: ai !== null },
      symbols: market === 'spot' ? symbols : [],
      capMaxUsd: capMax,
      settings,
    }
    return c.json(body)
  })

  /** Cards that were never answered (the app closed mid-card) do not linger in the store. */
  async function dropExpiredPlans(deviceId: string): Promise<void> {
    const at = now()
    for (const { key, value } of await store.list<StoredPlan>(`plan:${deviceId}:`)) if (!(value?.expiresAt > at)) await store.delete(key)
  }

  /** A reading of a command -> a confirm card, a question, or a refusal. Everything is logged. */
  async function toInterpretation(deviceId: string, demo: boolean, account: Account, positionId: string, read: Parsed, source: string, heard: string | null): Promise<Interpretation> {
    const log = (result: string) => logAction(store, deviceId, { at: now(), source, text: heard ? `"${heard}"` : read.ok ? describeIntent(read.intent) : '-', result })
    if (!read.ok) {
      await log(`asked again: ${read.message}`)
      return { kind: 'ask', heard, message: read.message }
    }
    const { positions } = await collect(deviceId, demo, account)
    const named = read.symbol ? positions.filter((p) => p.symbol === read.symbol) : []
    const position = named.find((p) => p.writable) ?? named[0] ?? positions.find((p) => p.id === positionId)
    if (!position) {
      await log('no such position')
      return { kind: 'refused', heard, message: read.symbol ? `No open ${read.symbol} position.` : 'That position is gone. Swipe to another one.' }
    }
    const settings = await loadSettings(store, deviceId, capMax)
    const outcome = planFor({ intent: read.intent, position, capUsd: settings.capUsd, deviceId, id: newId(), now: now(), source, heard })
    if (outcome.kind === 'cancelled') {
      await log('cancelled')
      return { kind: 'cancelled', heard }
    }
    if (outcome.kind !== 'plan') {
      await log(`${outcome.kind === 'ask' ? 'asked again' : 'refused'}: ${outcome.message}`)
      return { kind: outcome.kind, heard, message: outcome.message }
    }
    await dropExpiredPlans(deviceId)
    // The card remembers its account: a Yes after the key changed sends nothing (executePlan).
    await store.set(`plan:${deviceId}:${outcome.plan.id}`, { ...outcome.plan, account: account.ref } satisfies BoundPlan)
    return { kind: 'plan', heard, plan: outcome.plan.view }
  }

  app.post('/api/me/plan', async (c) => {
    const deviceId = deviceOf(c)
    if (await rateLimited(`rate:cmd:${deviceId}`, COMMANDS_PER_MINUTE)) return jsonError(c, 429, 'Too many commands, wait a moment')
    const body = (await c.req.json().catch(() => null)) as { positionId?: unknown; intent?: unknown; source?: unknown } | null
    const intent = validIntent(body?.intent)
    if (!intent || typeof body?.positionId !== 'string') return jsonError(c, 400, 'send positionId and a valid intent')
    const source = body.source === 'alert' ? 'alert' : 'menu'
    return c.json(await toInterpretation(deviceId, isDemo(c), accountOf(c), body.positionId, { ok: true, intent, symbol: null }, source, null))
  })

  app.post('/api/me/command', async (c) => {
    const deviceId = deviceOf(c)
    if (await rateLimited(`rate:cmd:${deviceId}`, COMMANDS_PER_MINUTE)) return jsonError(c, 429, 'Too many commands, wait a moment')
    const body = (await c.req.json().catch(() => null)) as { positionId?: unknown; text?: unknown } | null
    if (typeof body?.positionId !== 'string' || typeof body.text !== 'string' || body.text.length > 300) return jsonError(c, 400, 'send positionId and text (at most 300 characters)')
    const account = accountOf(c)
    const { positions } = await collect(deviceId, isDemo(c), account)
    const read = await interpret(body.text, positions.map((p) => p.symbol), aiFor(c))
    return c.json(await toInterpretation(deviceId, isDemo(c), account, body.positionId, read, 'voice', body.text.trim()))
  })

  app.post('/api/me/voice', async (c) => {
    const deviceId = deviceOf(c)
    const positionId = c.req.query('position') ?? ''
    if (!ai) return c.json({ kind: 'refused', heard: null, message: 'Voice needs OPENROUTER_API_KEY on the server. The menu has close half and close all.' } satisfies Interpretation)
    if (!trusted(c)) return c.json({ kind: 'refused', heard: null, message: ACCESS_NEEDED } satisfies Interpretation)
    if (await rateLimited(`rate:cmd:${deviceId}`, COMMANDS_PER_MINUTE)) return jsonError(c, 429, 'Too many commands, wait a moment')
    const wav = new Uint8Array(await c.req.arrayBuffer())
    if (wav.length < 44 || wav.length > MAX_AUDIO_BYTES || String.fromCharCode(...wav.subarray(0, 4)) !== 'RIFF') return jsonError(c, 400, 'send a WAV file of at most 1 MB')
    // The daily budget, per device and for the server, before anything reaches OpenRouter.
    if (!(await budget.take(deviceId))) return jsonError(c, 429, DAILY_VOICE_LIMIT)
    const heard = await ai.transcribe(wav, TRANSCRIBE_HINT)
    // Silence never becomes a command: the lens says so and nothing is planned.
    if (!heard.ok) return c.json({ kind: 'ask', heard: null, message: heard.nothingHeard ? `${NOTHING_HEARD}. Tap to try again.` : heard.message } satisfies Interpretation)
    const text = heard.text.trim()
    const account = accountOf(c)
    const { positions } = await collect(deviceId, isDemo(c), account)
    const read = await interpret(text, positions.map((p) => p.symbol), aiFor(c))
    return c.json(await toInterpretation(deviceId, isDemo(c), account, positionId, read, 'voice', text || null))
  })

  app.post('/api/me/plans/cancel', async (c) => {
    const deviceId = deviceOf(c)
    const body = (await c.req.json().catch(() => null)) as { planId?: unknown; reason?: unknown } | null
    if (typeof body?.planId !== 'string') return jsonError(c, 400, 'send planId')
    const plan = await store.get<StoredPlan>(`plan:${deviceId}:${body.planId}`)
    if (plan) {
      await store.delete(`plan:${deviceId}:${body.planId}`)
      await logAction(store, deviceId, { at: now(), source: plan.source, text: plan.view.question, result: body.reason === 'timeout' ? 'not confirmed in time, nothing sent' : 'No on the lens, nothing sent' })
    }
    return c.json({ ok: true })
  })

  app.post('/api/me/orders', async (c) => {
    const deviceId = deviceOf(c)
    const body = (await c.req.json().catch(() => null)) as { planId?: unknown } | null
    if (typeof body?.planId !== 'string') return jsonError(c, 400, 'send planId')
    return executePlan(c, deviceId, `plan:${deviceId}:${body.planId}`)
  })

  async function executePlan(c: Context<{ Variables: Vars }>, deviceId: string, key: string) {
    // A DEMO request without the access code may look, but never use up a real plan.
    const seen = await store.get<StoredPlan>(key)
    if (seen && seen.venue !== 'demo' && !trusted(c)) return jsonError(c, 403, ACCESS_NEEDED)
    // One plan, one order: the plan is taken out of the store in one atomic step before anything
    // is sent. Of two taps, or two server instances, only one gets it; the other sends nothing.
    const plan = await claim<BoundPlan>(key)
    if (!plan) return jsonError(c, 404, 'That confirm card expired or was already used. Nothing was sent.')
    if (plan.expiresAt < now()) return jsonError(c, 409, 'That confirm card expired. Nothing was sent.')
    if (await rateLimited(`rate:orders:${deviceId}`, ORDERS_PER_MINUTE)) return jsonError(c, 429, 'Too many orders in a minute. Nothing was sent.')
    if (plan.venue !== 'demo' && !trusted(c)) return jsonError(c, 403, ACCESS_NEEDED)
    // Only the account the card was made on: never the shared one for an own-key card, or the reverse.
    const account = accountOf(c)
    if (plan.venue === 'binance' && (account.ref === null || (plan.account ?? 'shared') !== account.ref)) return jsonError(c, 409, KEY_CHANGED)
    const venue = plan.venue === 'demo' ? createDemoVenue(store, deviceId, now) : plan.venue === 'binance' ? account.venue : null
    if (!venue?.execute) return jsonError(c, 403, 'That venue is read-only in Margin. Nothing was sent.')
    const log = (result: string) => logAction(store, deviceId, { at: now(), source: plan.source, text: plan.view.question, result })
    try {
      const snap = await venue.snapshot()
      if (!snap.status.ok) throw new BinanceError(snap.status.message ?? 'The venue did not answer', 502, null)
      const settings = await loadSettings(store, deviceId, capMax)
      const problem = recheck(plan, snap.positions.find((p) => p.id === plan.positionId), settings.capUsd)
      if (problem) {
        await log(`not sent: ${problem}`)
        return jsonError(c, 409, problem)
      }
      const result: ExecResult = await venue.execute(plan.action)
      await log(resultLog(result))
      return c.json({ ok: true, result })
    } catch (error: unknown) {
      const message = error instanceof NotTestnetError || error instanceof BinanceError || error instanceof Error ? error.message : 'Order failed'
      await log(`failed: ${message}`)
      // 504: no answer, so the order may or may not have gone through; the lens says so instead of "Not placed".
      // (jsonError in @headsup/server has no 504; the body is the same shape.)
      if (error instanceof BinanceError && error.noAnswer) return c.json({ ok: false, error: message }, 504)
      return jsonError(c, error instanceof NotTestnetError ? 403 : 502, message)
    }
  }

  app.notFound((c) => jsonError(c, 404, 'not found'))
  app.onError((error, c) => {
    console.error('[margin] server error', error instanceof Error ? error.message : String(error))
    return jsonError(c, 500, 'server error')
  })
  return app
}
