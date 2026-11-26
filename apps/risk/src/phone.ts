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

type Health = 'ok' | 'missing' | 'error' | 'unknown' | 'unused'

/** A status is a plain word; only a problem is amber (docs/style-guide.md, status words). */
const STATE: Record<Health, string> = { ok: 'OK', missing: 'Not set', error: 'Problem', unknown: 'Not checked', unused: 'Not needed' }

function statusRow(label: string, state: Health, detail: string): HTMLElement {
  return el('div', { class: 'status' }, el('div', { class: 'status-head' }, el('span', { class: 'status-label' }, label), el('span', { class: `state state-${state}` }, STATE[state])), detail ? el('p', { class: 'status-detail' }, detail) : null)
}

function setupSection(s: SetupStatus, demo: boolean): HTMLElement {
  const b = s.binance
  const h = s.hyperliquid
  return el(
    'section',
    { class: 'block' },
    el('h2', {}, 'Connections'),
    statusRow(b.market === 'spot' ? 'Binance spot testnet' : 'Binance futures testnet', !b.configured ? (demo ? 'unused' : 'missing') : b.ok === false ? 'error' : b.ok ? 'ok' : 'unknown', b.configured ? (b.message ?? b.host) : demo ? 'not needed in DEMO: the prices are made up' : s.ownKeys.ready ? 'add your key below' : 'BINANCE_TESTNET_API_KEY and _SECRET on the server'),
    s.account === 'none' ? null : el('p', { class: 'note' }, s.account === 'own' ? `Your own testnet account (key ending in ${s.ownKey?.hint ?? '?'}).` : `The shared demo account of this ${APP_NAME} server: everyone with the access code sees it.`),
    // Only when the server runs with ENABLE_HYPERLIQUID; off by default.
    h ? statusRow('Hyperliquid (read-only)', !h.address ? 'missing' : h.ok === false ? 'error' : 'ok', h.address ? `${shortAddress(h.address)} from ${h.from === 'phone' ? 'this page' : 'the server'}${h.message ? ` · ${h.message}` : ''}` : 'add an address below') : null,
    statusRow('Voice (OpenRouter)', s.openrouter.configured ? 'ok' : 'missing', s.openrouter.configured ? 'transcribes on the server' : 'OPENROUTER_API_KEY on the server'),
    el('p', { class: 'note' }, b.market === 'spot' ? `Spot testnet, pairs ${s.symbols.join(', ')}.` : 'USD-M futures testnet at ', b.market === 'spot' ? null : el('span', { class: 'nowrap' }, b.host), b.market === 'spot' ? null : '.', ' Every key stays on the server; this page never sees one.'),
  )
}

function settingsSection(s: SetupStatus, api: Api, demo: boolean, onSaved: () => void): HTMLElement {
  const threshold = el('input', { type: 'number', id: 'threshold', class: 'input input-num', step: '0.25', min: String(MIN_THRESHOLD_PCT), max: String(MAX_THRESHOLD_PCT), value: String(s.settings.thresholdPct), inputmode: 'decimal' }) as HTMLInputElement
  const cap = el('input', { type: 'number', id: 'cap', class: 'input input-num', step: '100', min: '10', max: String(s.capMaxUsd), value: String(s.settings.capUsd), inputmode: 'numeric' }) as HTMLInputElement
  const address = el('input', { type: 'text', id: 'hl-address', class: 'input', placeholder: '0x... (public address, read-only)', value: s.settings.hlAddress ?? '', autocapitalize: 'off', spellcheck: 'false' }) as HTMLInputElement
  // The quiet corner as two big segments instead of a select: one tap, both choices in view.
  const cornerChoice = (value: string, label: string) => {
    const radio = el('input', { type: 'radio', name: 'corner', value }) as HTMLInputElement
    radio.checked = s.settings.corner === value
    return el('label', {}, radio, label)
  }
  const corner = el('div', { class: 'segmented' }, cornerChoice('pnl', 'P&L this session'), cornerChoice('risk', 'Distance to your stop'))
  const cornerValue = () => (corner.querySelector('input:checked') as HTMLInputElement | null)?.value ?? s.settings.corner
  const result = el('p', { class: 'result', role: 'status' }, ' ')
  const save = el('button', { class: 'btn btn-primary', type: 'button' }, 'Save')
  save.addEventListener('click', () => {
    result.textContent = 'Saving...'
    api
      .put(withDemo('/api/me/settings', demo), { thresholdPct: Number(threshold.value), capUsd: Number(cap.value), ...(s.hyperliquid ? { hlAddress: address.value.trim() } : {}), corner: cornerValue() })
      .then(() => {
        result.textContent = 'Saved. The lens uses it on the next update.'
        onSaved()
      })
      .catch((error: unknown) => (result.textContent = `Not saved: ${error instanceof Error ? error.message : String(error)}`))
  })
  const withUnit = (input: HTMLElement, unit: string) => el('span', { class: 'input-unit' }, input, el('span', { class: 'unit', 'aria-hidden': 'true' }, unit))
  // The unit sits beside the number on screen; a screen reader hears it with the label.
  const field = (label: string, input: HTMLElement, help: string, unit = '') =>
    el('div', { class: 'field' }, el('label', { class: 'field-label', for: input.querySelector('input')?.id ?? input.id }, label, unit ? el('span', { class: 'visually-hidden' }, `, in ${unit}`) : null), input, el('span', { class: 'field-help' }, help))
  return el(
    'section',
    { class: 'block' },
    el('h2', {}, 'Settings'),
    field('Alert when your stop is within', withUnit(threshold, '%'), `Percent of the price. Default 2 %. ${MIN_THRESHOLD_PCT}-${MAX_THRESHOLD_PCT} %.`, 'percent of the price'),
    field('Size cap per order', withUnit(cap, 'USDT'), `Margin refuses any order above this. Upper limit ${formatMoney(s.capMaxUsd)} USDT (RISK_MAX_ORDER_USD).`, 'USDT'),
    s.hyperliquid ? field('Hyperliquid address to follow', address, 'Positions, margin and liquidation prices are read from the public info API. Margin never trades on Hyperliquid.') : null,
    el('fieldset', { class: 'field' }, el('legend', { class: 'field-label' }, 'Quiet page corner'), corner, el('span', { class: 'field-help' }, 'After 15 s without input the lens shows only this value.')),
    el('div', { class: 'actions' }, save),
    result,
  )
}

function actionsSection(actions: readonly ActionEntry[]): HTMLElement {
  const entry = (a: ActionEntry) =>
    el('li', {}, el('time', { datetime: new Date(a.at).toISOString() }, new Date(a.at).toLocaleTimeString()), el('span', { class: 'what' }, el('span', { class: 'source' }, a.source), ' ', a.text), el('span', { class: 'outcome' }, a.result))
  const list = actions.length === 0 ? el('p', { class: 'muted' }, 'Nothing yet. Commands, confirm cards and orders show up here.') : el('ol', { class: 'tape' }, ...actions.map(entry))
  return el('section', { class: 'block' }, el('h2', {}, 'Recent actions'), list)
}

function safetySection(capUsd: number, api: Api, demo: boolean): HTMLElement {
  const forget = el('button', { class: 'btn', type: 'button' }, 'Forget my data')
  const result = el('p', { class: 'result', role: 'status' }, ' ')
  let armed = false
  // Two taps, so a stray one deletes nothing.
  forget.addEventListener('click', () => {
    if (!armed) {
      armed = true
      forget.dataset.armed = 'true'
      forget.textContent = 'Tap again to delete'
      result.textContent = `Deletes your settings, actions log, session, open cards and your own key on the ${APP_NAME} server.`
      return
    }
    armed = false
    delete forget.dataset.armed
    forget.textContent = 'Forget my data'
    result.textContent = 'Deleting...'
    api
      .del(withDemo('/api/me/data', demo))
      .then(() => (result.textContent = `Deleted. ${APP_NAME} starts a fresh session on the next update.`))
      .catch((error: unknown) => (result.textContent = `Not deleted: ${error instanceof Error ? error.message : String(error)}`))
  })
  return el(
    'section',
    { class: 'block' },
    el('h2', {}, 'Safety and privacy'),
    el('p', {}, `Binance TESTNET only: the server refuses every other host. Every order only reduces a position (spot: sells only what you hold, and a partial close sets your stop again on the rest; futures: reduce-only closes and closePosition stops), at most ${formatMoney(capUsd)} USDT, and waits for a Yes on the glasses. Not financial advice.`),
    el('p', { class: 'muted' }, 'Keys stay on the server. The audio of a command goes to OpenRouter for a transcript and is not kept.'),
    el('p', {}, el('a', { href: `${API_URL}/privacy`, target: '_blank', rel: 'noopener' }, `What ${APP_NAME} stores, and for how long`)),
    el('div', { class: 'actions' }, forget),
    result,
  )
}

/** A server that refuses this device until the access code is typed (or that is locked). */
export const needsCode = (access: AccessView): boolean => !access.ready || !access.admitted

/** The access code is the second way in, next to an own key: the server's shared demo account. */
const OPEN_INTRO = `Got an access code for this ${APP_NAME} server? Type it once to use its shared demo account; this phone page and your glasses stay unlocked.`

/** The access code, typed once per device; the field is drawn once so a refresh never drops it. */
function accessSection(api: Api, onUnlocked: () => void): { node: HTMLElement; show(access: AccessView): void } {
  const input = el('input', { type: 'password', id: 'access-code', class: 'input input-secret', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false' }) as HTMLInputElement
  const intro = el('p', {}, OPEN_INTRO)
  const result = el('p', { class: 'result warn', role: 'alert' }, ' ')
  const unlock = el('button', { class: 'btn', type: 'button' }, 'Unlock')
  const form = el('div', {}, el('div', { class: 'field' }, el('label', { for: 'access-code', class: 'field-label' }, 'Access code'), input), el('div', { class: 'actions' }, unlock))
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
  const node = el('section', { class: 'block' }, el('h2', {}, 'Access code'), intro, form, result)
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
    'header',
    { class: 'top' },
    el('div', { class: 'top-row' }, el('h1', {}, APP_NAME), demo ? el('span', { class: 'badge badge-attention' }, 'DEMO') : el('span', { class: 'badge' }, 'TESTNET')),
    el('p', { class: 'muted' }, 'A trading session on the glasses · Binance spot TESTNET'),
    demo ? el('p', { class: 'notice' }, 'DEMO mode: the lens shows made-up positions, nothing is sent anywhere.', switchDemo ? ' ' : null, switchDemo ? leaveDemoButton(switchDemo) : null) : null,
  )
  const setupBox = el('div', {}, el('section', { class: 'block' }, el('p', { class: 'muted' }, 'Checking connections...')))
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
        // Most people bring a key; DEMO is the quick look; the code is only for those who were given one.
        const parts = access.ready ? [keyBox, ...(demoBox ? [demoBox] : []), gate.node] : [gate.node]
        if (parts.some((p) => !setupBox.contains(p))) setupBox.replaceChildren(...parts)
        return
      }
      gate = null
      const setup = await a.get<SetupStatus>(withDemo('/api/me/setup', demo))
      connBox.replaceChildren(setupSection(setup, demo))
      safetyBox.replaceChildren(safetySection(setup.settings.capUsd, a, demo))
      if (!formShown) {
        formShown = true
        formBox.replaceChildren(settingsSection(setup, a, demo, () => void loadSetup()))
      }
      setupBox.replaceChildren(...[connBox, ...(keyStatus ? [keyBox] : []), formBox, safetyBox])
    } catch (error: unknown) {
      formShown = false
      setupBox.replaceChildren(el('section', { class: 'block' }, el('h2', {}, 'Connections'), el('p', {}, error instanceof ApiError && error.status === 0 ? error.message : `${APP_NAME} server: ${error instanceof Error ? error.message : String(error)}`), el('p', { class: 'note' }, 'Start it with npm run server, or check VITE_API_URL.')))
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
