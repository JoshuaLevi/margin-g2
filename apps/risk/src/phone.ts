// The phone page (the Even app shows the WebView's DOM on the phone): what is connected, the
// alert threshold, the size cap, and what Margin did recently.
// Text goes in with textContent only, never as HTML.
import type { AccessView } from '@headsup/server/access'
import { APP_NAME } from '../shared/brand'
import { formatMoney, shortAddress } from '../shared/format'
import { MAX_THRESHOLD_PCT, MIN_THRESHOLD_PCT } from '../shared/risk'
import type { ActionEntry, SetupStatus } from '../shared/types'
import { ApiError, type Api } from './api'
import { API_URL, withDemo } from './config'
import { demoSection, KEY_ROUTE, keySection, leaveDemoButton, type KeyStatus } from './phone-key'

type Child = Node | string | null | false

function el(tag: string, attrs: Record<string, string> = {}, ...children: Child[]): HTMLElement {
  const node = document.createElement(tag)
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v)
  for (const c of children) if (c) node.append(typeof c === 'string' ? document.createTextNode(c) : c)
  return node
}

function statusRow(label: string, state: 'ok' | 'missing' | 'error' | 'unknown', detail: string): HTMLElement {
  const mark = state === 'ok' ? 'ok' : state === 'missing' ? 'not set' : state === 'error' ? 'problem' : 'not checked'
  return el('div', { class: 'row', style: 'justify-content: space-between; align-items: baseline' }, el('strong', {}, label), el('span', { class: state === 'ok' ? '' : 'muted' }, `${mark}${detail ? ` · ${detail}` : ''}`))
}

function setupSection(s: SetupStatus): HTMLElement {
  const b = s.binance
  const h = s.hyperliquid
  return el(
    'section',
    {},
    el('h2', {}, 'CONNECTIONS'),
    statusRow(b.market === 'spot' ? 'Binance spot testnet' : 'Binance futures testnet', !b.configured ? 'missing' : b.ok === false ? 'error' : b.ok ? 'ok' : 'unknown', b.configured ? (b.message ?? b.host) : s.ownKeys.ready ? 'add your key below' : 'BINANCE_TESTNET_API_KEY and _SECRET on the server'),
    s.account === 'none' ? null : el('p', { class: 'muted' }, s.account === 'own' ? `Your own testnet account (key ending in ${s.ownKey?.hint ?? '?'}).` : `The shared demo account of this ${APP_NAME} server: everyone with the access code sees it.`),
    // Only when the server runs with ENABLE_HYPERLIQUID; off by default.
    h ? statusRow('Hyperliquid (read-only)', !h.address ? 'missing' : h.ok === false ? 'error' : 'ok', h.address ? `${shortAddress(h.address)} from ${h.from === 'phone' ? 'this page' : 'the server'}${h.message ? ` · ${h.message}` : ''}` : 'add an address below') : null,
    statusRow('Voice (OpenRouter)', s.openrouter.configured ? 'ok' : 'missing', s.openrouter.configured ? 'transcribes on the server' : 'OPENROUTER_API_KEY on the server'),
    el('p', { class: 'muted' }, b.market === 'spot' ? `Spot testnet, pairs ${s.symbols.join(', ')}.` : 'USD-M futures testnet at ', b.market === 'spot' ? null : el('span', { class: 'nowrap' }, b.host), b.market === 'spot' ? null : '.', ' Every key stays on the server; this page never sees one.'),
  )
}

function settingsSection(s: SetupStatus, api: Api, demo: boolean, onSaved: () => void): HTMLElement {
  const threshold = el('input', { type: 'number', step: '0.25', min: String(MIN_THRESHOLD_PCT), max: String(MAX_THRESHOLD_PCT), value: String(s.settings.thresholdPct), inputmode: 'decimal' }) as HTMLInputElement
  const cap = el('input', { type: 'number', step: '100', min: '10', max: String(s.capMaxUsd), value: String(s.settings.capUsd), inputmode: 'numeric' }) as HTMLInputElement
  const address = el('input', { type: 'text', placeholder: '0x... (public address, read-only)', value: s.settings.hlAddress ?? '', autocapitalize: 'off', spellcheck: 'false' }) as HTMLInputElement
  const corner = el('select', {}, el('option', { value: 'pnl' }, 'P&L this session'), el('option', { value: 'risk' }, 'Distance to your stop')) as HTMLSelectElement
  corner.value = s.settings.corner
  const result = el('p', { class: 'muted' }, ' ')
  const save = el('button', { class: 'primary' }, 'Save')
  save.addEventListener('click', () => {
    result.textContent = 'Saving...'
    api
      .put(withDemo('/api/me/settings', demo), { thresholdPct: Number(threshold.value), capUsd: Number(cap.value), ...(s.hyperliquid ? { hlAddress: address.value.trim() } : {}), corner: corner.value })
      .then(() => {
        result.textContent = 'Saved. The lens uses it on the next update.'
        onSaved()
      })
      .catch((error: unknown) => (result.textContent = `Not saved: ${error instanceof Error ? error.message : String(error)}`))
  })
  const field = (label: string, input: HTMLElement, help: string) => el('label', { style: 'display: block; margin-top: 12px' }, el('div', {}, label), input, el('div', { class: 'muted' }, help))
  return el(
    'section',
    {},
    el('h2', {}, 'SETTINGS'),
    field('Alert when your stop is within', threshold, `Percent of the price. Default 2 %. ${MIN_THRESHOLD_PCT}-${MAX_THRESHOLD_PCT} %.`),
    field('Size cap per order (USDT)', cap, `Margin refuses any order above this. Upper limit ${formatMoney(s.capMaxUsd)} (RISK_MAX_ORDER_USD).`),
    s.hyperliquid ? field('Hyperliquid address to follow', address, 'Positions, margin and liquidation prices are read from the public info API. Margin never trades on Hyperliquid.') : null,
    field('Quiet page corner', corner, 'After 15 s without input the lens shows only this value.'),
    el('div', { class: 'row' }, save),
    result,
  )
}

function actionsSection(actions: readonly ActionEntry[]): HTMLElement {
  const list = actions.length === 0 ? [el('p', { class: 'muted' }, 'Nothing yet. Commands, confirm cards and orders show up here.')] : actions.map((a) => el('div', { style: 'margin-top: 10px' }, el('div', {}, `${new Date(a.at).toLocaleTimeString()} · ${a.source} · ${a.text}`), el('div', { class: 'muted' }, a.result)))
  return el('section', {}, el('h2', {}, 'RECENT ACTIONS'), ...list)
}

function safetySection(capUsd: number, api: Api, demo: boolean): HTMLElement {
  const forget = el('button', {}, 'Forget my data')
  const result = el('p', { class: 'muted', role: 'status' }, ' ')
  let armed = false
  // Two taps, so a stray one deletes nothing.
  forget.addEventListener('click', () => {
    if (!armed) {
      armed = true
      forget.textContent = 'Tap again to delete'
      result.textContent = `Deletes your settings, actions log, session, open cards and your own key on the ${APP_NAME} server.`
      return
    }
    armed = false
    forget.textContent = 'Forget my data'
    result.textContent = 'Deleting...'
    api
      .del(withDemo('/api/me/data', demo))
      .then(() => (result.textContent = `Deleted. ${APP_NAME} starts a fresh session on the next update.`))
      .catch((error: unknown) => (result.textContent = `Not deleted: ${error instanceof Error ? error.message : String(error)}`))
  })
  return el(
    'section',
    {},
    el('h2', {}, 'SAFETY AND PRIVACY'),
    el('p', {}, `Binance TESTNET only: the server refuses every other host. Every order only reduces a position (spot: sells only what you hold, and a partial close sets your stop again on the rest; futures: reduce-only closes and closePosition stops), at most ${formatMoney(capUsd)} USDT, and waits for a Yes on the glasses. Not financial advice.`),
    el('p', { class: 'muted' }, 'Keys stay on the server. The audio of a command goes to OpenRouter for a transcript and is not kept.'),
    el('p', {}, el('a', { href: `${API_URL}/privacy`, target: '_blank', rel: 'noopener' }, `What ${APP_NAME} stores, and for how long`)),
    el('div', { class: 'row' }, forget),
    result,
  )
}

/** A server that refuses this device until the access code is typed (or that is locked). */
export const needsCode = (access: AccessView): boolean => !access.ready || !access.admitted

/** The access code is the second way in, next to an own key: the server's shared demo account. */
const OPEN_INTRO = `Got an access code for this ${APP_NAME} server? Type it once to use its shared demo account; this phone page and your glasses stay unlocked.`

/** The access code, typed once per device; the field is drawn once so a refresh never drops it. */
function accessSection(api: Api, onUnlocked: () => void): { node: HTMLElement; show(access: AccessView): void } {
  const input = el('input', { type: 'password', id: 'access-code', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', placeholder: 'Access code' }) as HTMLInputElement
  const intro = el('p', {}, OPEN_INTRO)
  const result = el('p', { class: 'warn', role: 'alert' }, ' ')
  const unlock = el('button', { class: 'primary' }, 'Unlock')
  const form = el('div', {}, el('label', { for: 'access-code', style: 'display: block; margin-top: 12px' }, 'Access code'), input, el('div', { class: 'row' }, unlock))
  const submit = () => {
    const typed = input.value.trim()
    if (!typed) return void (result.textContent = 'Type the access code')
    result.textContent = 'Checking...'
    api
      .post<AccessView>('/api/me/access', { code: typed })
      .then(() => {
        input.value = ''
        result.textContent = ' '
        onUnlocked()
      })
      .catch((error: unknown) => (result.textContent = error instanceof Error ? error.message : String(error)))
  }
  unlock.addEventListener('click', submit)
  input.addEventListener('keydown', (e) => {
    if ((e as KeyboardEvent).key === 'Enter') submit()
  })
  const node = el('section', {}, el('h2', {}, 'ACCESS CODE'), intro, result, form)
  return {
    node,
    show(access) {
      const locked = !access.ready
      form.style.display = locked ? 'none' : ''
      intro.textContent = locked ? `This ${APP_NAME} server is locked: ${access.problem ?? 'it has no access code'}. Set ACCESS_CODE on the server (SETUP.md, Vercel step), then open this page again.` : OPEN_INTRO
    },
  }
}

/** `switchDemo`: turns DEMO on or off for this device and reloads (the packed app has no URL to change). */
export function startPhonePage(root: HTMLElement, connect: () => Promise<Api>, demo: boolean, switchDemo?: (on: boolean) => void): void {
  const header = el(
    'div',
    {},
    el('h1', {}, APP_NAME, demo ? el('span', { class: 'badge' }, 'DEMO') : null),
    el('p', { class: 'muted' }, 'A trading session on the glasses · Binance spot TESTNET'),
    demo ? el('p', { class: 'warn' }, 'DEMO mode: the lens shows made-up positions, nothing is sent anywhere.') : null,
    demo && switchDemo ? leaveDemoButton(switchDemo) : null,
  )
  const setupBox = el('div', {}, el('section', {}, el('p', { class: 'muted' }, 'Checking connections...')))
  const actionsBox = el('div', {})
  root.replaceChildren(header, setupBox, actionsBox)

  let formShown = false
  const connBox = el('div', {})
  const formBox = el('div', {})
  const safetyBox = el('div', {})

  let gate: ReturnType<typeof accessSection> | null = null
  // The own-key section is drawn again only when the key changes, so typing is never interrupted.
  const keyBox = el('div', {})
  const demoBox = switchDemo ? demoSection(switchDemo) : null
  let keyShown: string | null = null
  function showKey(status: KeyStatus, a: Api): void {
    const shape = `${status.key?.hint ?? '-'} ${status.ready}`
    if (shape === keyShown) return
    keyShown = shape
    keyBox.replaceChildren(keySection(status, a, () => void loadSetup().then(loadActions)))
  }

  /** Refreshes the connection status; the forms are drawn once, so typing is never interrupted. */
  async function loadSetup(): Promise<void> {
    try {
      const a = await connect()
      // DEMO runs without the code (made-up venue only); the real path asks for it first.
      const [access, keyStatus] = demo ? [null, null] : await Promise.all([a.get<AccessView>('/api/me/access'), a.get<KeyStatus>(KEY_ROUTE)])
      if (keyStatus) showKey(keyStatus, a)
      // Two ways in: a key of your own (no code), or the access code (the shared demo account).
      if (access && needsCode(access) && !(access.ready && keyStatus?.key)) {
        formShown = false
        if (!gate) gate = accessSection(a, () => void loadSetup().then(loadActions))
        gate.show(access)
        const parts = access.ready ? [keyBox, gate.node, ...(demoBox ? [demoBox] : [])] : [gate.node]
        if (parts.some((p) => !setupBox.contains(p))) setupBox.replaceChildren(...parts)
        return
      }
      gate = null
      const setup = await a.get<SetupStatus>(withDemo('/api/me/setup', demo))
      connBox.replaceChildren(setupSection(setup))
      safetyBox.replaceChildren(safetySection(setup.settings.capUsd, a, demo))
      if (!formShown) {
        formShown = true
        formBox.replaceChildren(settingsSection(setup, a, demo, () => void loadSetup()))
      }
      setupBox.replaceChildren(...[connBox, ...(keyStatus ? [keyBox] : []), formBox, safetyBox])
    } catch (error: unknown) {
      formShown = false
      setupBox.replaceChildren(el('section', {}, el('h2', {}, 'CONNECTIONS'), el('p', {}, error instanceof ApiError && error.status === 0 ? error.message : `${APP_NAME} server: ${error instanceof Error ? error.message : String(error)}`), el('p', { class: 'muted' }, 'Start it with npm run server, or check VITE_API_URL.')))
    }
  }

  async function loadActions(): Promise<void> {
    // Refused until the code is typed: no point asking every 5 s.
    if (gate) return
    try {
      const { actions } = await (await connect()).get<{ actions: ActionEntry[] }>(withDemo('/api/me/actions', demo))
      actionsBox.replaceChildren(actionsSection(actions))
    } catch {
      // The connections box already says the server is not reachable.
    }
  }

  // Actions after the first setup: a device without the code or a key would only be refused.
  void loadSetup().then(loadActions)
  const every = (window as unknown as { __nativeSetInterval?: (fn: () => void, ms: number) => unknown }).__nativeSetInterval ?? ((fn: () => void, ms: number) => setInterval(fn, ms))
  every(() => void loadActions(), 5_000)
  every(() => void loadSetup(), 60_000)
}
