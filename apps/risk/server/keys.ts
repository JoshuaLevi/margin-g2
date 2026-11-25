// A Binance testnet key of the wearer's own, per device. The phone page sends it once; the server
// checks it with one signed read, seals it (AES-256-GCM, @headsup/server/sealed, the store key as
// additional data) and never sends it back: the phone page only ever sees the last four characters
// of the API key. Forget my data, or Remove on the phone page, deletes it.
//
//   DATA_ENCRYPTION_KEY set and valid   own keys work, sealed at rest
//   not set, or malformed               own keys are off (also on the Mac): nothing is stored plain
//
// A device with its own key trades its own testnet account; a device admitted with the access
// code and no key of its own uses the server's shared testnet account (server/accounts.ts).
import { createHash } from 'node:crypto'
import type { Env } from '@headsup/server/env'
import { dataKeyRule, sealedStore } from '@headsup/server/sealed'
import type { Store } from '@headsup/server/store'
import { BinanceError, createBinanceClient, type BinanceKeys, type HttpFetch } from './binance/client'

export const KEY_PREFIX = 'margin:key:'
/** Behind requireDevice, never behind the access gate: where a device without the code gets in. */
export const KEY_PATH = '/api/me/binance-key'

export const KEYS_OFF = 'Own keys need DATA_ENCRYPTION_KEY on the server (SETUP.md)'
export const KEY_SHAPE = 'Paste the API key and the secret of an HMAC_SHA256 key from testnet.binance.vision'
export const KEY_REFUSED = 'Binance testnet refused this key. Copy the API key and the secret again from testnet.binance.vision'
export const KEY_CANNOT_TRADE = 'This key cannot trade. Make a new HMAC_SHA256 key on testnet.binance.vision'
export const KEY_NO_ANSWER = 'Binance testnet did not answer. Nothing was saved; try again'

export interface StoredKey extends BinanceKeys {
  readonly savedAt: number
  /** The last four characters of the API key, for the phone page. */
  readonly hint: string
}

/** What the phone page may see of a stored key. */
export interface KeyView {
  readonly hint: string
  readonly savedAt: number
}

export interface KeyStore {
  /** False when the server cannot seal keys: then none are read or stored. */
  readonly ready: boolean
  readonly problem: string | null
  get(deviceId: string): Promise<StoredKey | null>
  save(deviceId: string, keys: BinanceKeys, at: number): Promise<KeyView>
  /** Works even while keys are off, so a device can always delete what it stored. */
  remove(deviceId: string): Promise<void>
}

export const keyName = (deviceId: string): string => `${KEY_PREFIX}${deviceId}`

export function viewOf(key: StoredKey): KeyView {
  return { hint: key.hint, savedAt: key.savedAt }
}

/** A short, one-way name for a key: which account a confirm card was made on. Never the key. */
export function keyFingerprint(keys: BinanceKeys): string {
  return createHash('sha256').update(`margin key\n${keys.apiKey}\n${keys.apiSecret}`).digest('hex').slice(0, 16)
}

export function createKeyStore(raw: Store, env: Env, log: (message: string) => void = () => undefined): KeyStore {
  const rule = dataKeyRule(env)
  const sealed = rule.key ? sealedStore(raw, { key: rule.key, prefixes: [KEY_PREFIX], onDrop: () => log('a stored Binance key no longer opens with DATA_ENCRYPTION_KEY and was dropped') }) : null
  const problem = sealed ? null : rule.kind === 'locked' ? (rule.problem ?? KEYS_OFF) : KEYS_OFF
  return {
    ready: sealed !== null,
    problem,
    async get(deviceId) {
      if (!sealed) return null
      const key = await sealed.get<StoredKey>(keyName(deviceId))
      return key && typeof key.apiKey === 'string' && typeof key.apiSecret === 'string' ? key : null
    },
    async save(deviceId, keys, at) {
      if (!sealed) throw new Error(problem ?? KEYS_OFF)
      const stored: StoredKey = { apiKey: keys.apiKey, apiSecret: keys.apiSecret, savedAt: at, hint: keys.apiKey.slice(-4) }
      await sealed.set(keyName(deviceId), stored)
      return viewOf(stored)
    },
    remove: (deviceId) => raw.delete(keyName(deviceId)),
  }
}

const KEY_TEXT = /^[A-Za-z0-9]{32,128}$/

export type KeyInput = { readonly ok: true; readonly keys: BinanceKeys } | { readonly ok: false; readonly error: string }

/** What the phone page sent, trimmed and checked for the shape of a Binance HMAC key. */
export function readKeyInput(body: unknown): KeyInput {
  const v = (body ?? {}) as { apiKey?: unknown; apiSecret?: unknown }
  const apiKey = typeof v.apiKey === 'string' ? v.apiKey.trim() : ''
  const apiSecret = typeof v.apiSecret === 'string' ? v.apiSecret.trim() : ''
  if (!KEY_TEXT.test(apiKey) || !KEY_TEXT.test(apiSecret) || apiKey === apiSecret) return { ok: false, error: KEY_SHAPE }
  return { ok: true, keys: { apiKey, apiSecret } }
}

export type KeyCheck = { readonly ok: true } | { readonly ok: false; readonly status: 422 | 502; readonly error: string }

export interface KeyCheckOptions {
  readonly base: string
  readonly market: 'spot' | 'futures'
  readonly fetch: HttpFetch
  readonly now: () => number
}

/**
 * One signed, read-only call with the new key before it is stored: the account on the testnet the
 * server trades on. A real (mainnet) key never signs on a testnet, so it is refused and never kept.
 */
export async function checkKey(keys: BinanceKeys, o: KeyCheckOptions): Promise<KeyCheck> {
  const spot = o.market === 'spot'
  const client = createBinanceClient({ keys, base: o.base, timePath: spot ? '/api/v3/time' : '/fapi/v1/time', fetch: o.fetch, now: o.now })
  try {
    const account = await client.signed<{ canTrade?: unknown }>('GET', spot ? '/api/v3/account' : '/fapi/v3/account', spot ? { omitZeroBalances: true } : {})
    if (spot && account?.canTrade !== true) return { ok: false, status: 422, error: KEY_CANNOT_TRADE }
    return { ok: true }
  } catch (error: unknown) {
    if (error instanceof BinanceError && error.noAnswer) return { ok: false, status: 502, error: KEY_NO_ANSWER }
    if (error instanceof BinanceError && error.status >= 400 && error.status < 500 && error.status !== 429 && error.status !== 418) return { ok: false, status: 422, error: KEY_REFUSED }
    return { ok: false, status: 502, error: KEY_NO_ANSWER }
  }
}
