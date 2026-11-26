// The phone page's own-key section: the wearer's Binance spot testnet key, pasted once. The server
// checks it, keeps it sealed and answers only its last four characters; this page never shows or
// keeps the key itself, and empties the fields after a save. Text goes in with textContent only.
import { APP_NAME } from '../shared/brand'
import type { Api } from './api'

/** GET /api/me/binance-key (server/key-routes.ts). */
export interface KeyStatus {
  readonly key: { readonly hint: string; readonly savedAt: number } | null
  readonly ready: boolean
  readonly problem: string | null
  readonly market: 'spot' | 'futures'
  readonly host: string
}

export const KEY_ROUTE = '/api/me/binance-key'
export const TESTNET_URL = 'https://testnet.binance.vision'

type Child = Node | string | null | false

function el(tag: string, attrs: Record<string, string> = {}, ...children: Child[]): HTMLElement {
  const node = document.createElement(tag)
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v)
  for (const c of children) if (c) node.append(typeof c === 'string' ? document.createTextNode(c) : c)
  return node
}

// No placeholder: the label above already names the field.
const secretField = (id: string) => el('input', { type: 'password', id, class: 'input input-secret', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false' }) as HTMLInputElement

/** A key is saved: its last four characters, and Remove (two taps). */
function savedView(status: KeyStatus, api: Api, onChanged: () => void): HTMLElement {
  const remove = el('button', { class: 'btn', type: 'button' }, 'Remove my key')
  const result = el('p', { class: 'result', role: 'status' }, ' ')
  let armed = false
  remove.addEventListener('click', () => {
    if (!armed) {
      armed = true
      remove.dataset.armed = 'true'
      remove.textContent = 'Tap again to remove'
      result.textContent = `Deletes your key from the ${APP_NAME} server. Your testnet account itself stays as it is.`
      return
    }
    armed = false
    delete remove.dataset.armed
    result.textContent = 'Removing...'
    api
      .del(KEY_ROUTE)
      .then(() => onChanged())
      .catch((error: unknown) => (result.textContent = `Not removed: ${error instanceof Error ? error.message : String(error)}`))
  })
  return el(
    'div',
    {},
    el('p', {}, `${APP_NAME} trades your own Binance spot testnet account with the key ending in `, el('strong', { class: 'key-hint nowrap' }, status.key?.hint ?? ''), '.'),
    el('p', { class: 'muted' }, 'The key is kept encrypted on the server and never shown again, not even here.'),
    el('div', { class: 'actions' }, remove),
    result,
  )
}

/** No key yet: where to get one, and two fields. */
function formView(api: Api, onChanged: () => void): HTMLElement {
  const apiKey = secretField('binance-api-key')
  const apiSecret = secretField('binance-api-secret')
  const save = el('button', { class: 'btn btn-primary', type: 'button' }, 'Save my key')
  const result = el('p', { class: 'result warn', role: 'alert' }, ' ')
  save.addEventListener('click', () => {
    if (!apiKey.value.trim() || !apiSecret.value.trim()) return void (result.textContent = 'Paste both the API Key and the Secret Key')
    result.textContent = 'Checking the key with Binance testnet...'
    api
      .put(KEY_ROUTE, { apiKey: apiKey.value, apiSecret: apiSecret.value })
      .then(() => {
        apiKey.value = ''
        apiSecret.value = ''
        result.textContent = ' '
        onChanged()
      })
      .catch((error: unknown) => (result.textContent = error instanceof Error ? error.message : String(error)))
  })
  const field = (label: string, input: HTMLInputElement) => el('div', { class: 'field' }, el('label', { class: 'field-label', for: input.id }, label), input)
  return el(
    'div',
    {},
    el('p', {}, 'Use your own Binance spot testnet account: virtual money, no access code needed.'),
    el(
      'ol',
      {},
      el('li', {}, 'Open ', el('a', { href: TESTNET_URL, target: '_blank', rel: 'noopener' }, 'testnet.binance.vision'), ' and choose Log In with GitHub.'),
      el('li', {}, 'Choose Generate HMAC_SHA256 Key and copy the API Key and the Secret Key (shown once).'),
      el('li', {}, 'Paste both here and save.'),
    ),
    field('API Key', apiKey),
    field('Secret Key', apiSecret),
    el('div', { class: 'actions' }, save),
    result,
    el('p', { class: 'note' }, `${APP_NAME} checks the key with one read, keeps it encrypted on its server and only ever shows its last four characters. Testnet keys only: a real Binance key does not work here.`),
  )
}

/** The section, for any state: saved, a form, or why this server cannot keep keys. */
export function keySection(status: KeyStatus, api: Api, onChanged: () => void): HTMLElement {
  const body = status.key ? savedView(status, api, onChanged) : status.ready ? formView(api, onChanged) : el('p', { class: 'muted' }, `${status.problem ?? 'Own keys are off on this server'}.`)
  return el('section', { class: 'block' }, el('h2', {}, 'Your Binance testnet key'), body)
}

/** DEMO from the phone page: made-up data on the lens, nothing sent anywhere. */
export function demoSection(switchDemo: (on: boolean) => void): HTMLElement {
  const button = el('button', { class: 'btn', type: 'button' }, 'Try DEMO first')
  button.addEventListener('click', () => switchDemo(true))
  return el('section', { class: 'block' }, el('h2', {}, 'DEMO'), el('p', { class: 'muted' }, 'See the whole session on made-up data first: no key, nothing sent anywhere.'), el('div', { class: 'actions' }, button))
}

/** In DEMO: the way back to the real path, a quiet text button at the end of the DEMO line. */
export function leaveDemoButton(switchDemo: (on: boolean) => void): HTMLElement {
  const button = el('button', { class: 'linkbtn', type: 'button' }, 'Leave DEMO')
  button.addEventListener('click', () => switchDemo(false))
  return button
}
