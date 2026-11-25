// GET, PUT and DELETE on KEY_PATH: the wearer's own Binance testnet key, from the phone page.
// Mounted behind requireDevice only, so a device without the access code can bring a key. A key is
// stored only after one signed read with it worked; the answer names only its last four characters.
// Failed checks are limited per device and per network, so the server cannot be used to try keys.
import { createHash } from 'node:crypto'
import { Hono } from 'hono'
import { clientAddress, wrongTries } from '@headsup/server/access'
import { jsonError, type DeviceVars } from '@headsup/server/http'
import type { Store } from '@headsup/server/store'
import type { BinanceKeys, HttpFetch } from './binance/client'
import { checkKey, KEY_PATH, readKeyInput, viewOf, type KeyStore, type KeyView } from './keys'

export const TOO_MANY_KEY_TRIES = 'Too many keys that did not work. Wait 15 minutes and try again'

/** What GET answers: never the key, only whether there is one and its last four characters. */
export interface KeyStatus {
  readonly ok: true
  readonly key: KeyView | null
  readonly ready: boolean
  readonly problem: string | null
  readonly market: 'spot' | 'futures'
  readonly host: string
}

export interface KeyRouteDeps {
  readonly keys: KeyStore
  readonly store: Store
  readonly now: () => number
  readonly fetch: HttpFetch
  readonly base: string
  readonly market: 'spot' | 'futures'
  /** After a key was saved or removed: a new session, no open cards, no cached venue for the old key. */
  readonly changed: (deviceId: string, previous: BinanceKeys | null, saved: KeyView | null) => Promise<void>
}

const short = (text: string): string => createHash('sha256').update(text, 'utf8').digest('hex').slice(0, 16)

export function keyRoutes(d: KeyRouteDeps) {
  const app = new Hono<{ Variables: DeviceVars }>()
  const tries = wrongTries(d.store, d.now)
  const host = new URL(d.base).host

  app.get(KEY_PATH, async (c) => {
    const key = await d.keys.get(c.get('device').id)
    return c.json({ ok: true, key: key ? viewOf(key) : null, ready: d.keys.ready, problem: d.keys.problem, market: d.market, host } satisfies KeyStatus)
  })

  app.put(KEY_PATH, async (c) => {
    const deviceId = c.get('device').id
    if (!d.keys.ready) return jsonError(c, 503, d.keys.problem ?? 'Own keys are off on this server')
    // Raw addresses never go into the store.
    const limitKeys = [`binkey:ip:${short(clientAddress(c))}`, `binkey:device:${deviceId}`]
    if (await tries.blocked(limitKeys)) return jsonError(c, 429, TOO_MANY_KEY_TRIES)
    const input = readKeyInput(await c.req.json().catch(() => null))
    if (!input.ok) {
      await tries.note(limitKeys)
      return jsonError(c, 400, input.error)
    }
    const check = await checkKey(input.keys, { base: d.base, market: d.market, fetch: d.fetch, now: d.now })
    if (!check.ok) {
      if (check.status === 422) await tries.note(limitKeys)
      return jsonError(c, check.status, check.error)
    }
    const previous = await d.keys.get(deviceId)
    const saved = await d.keys.save(deviceId, input.keys, d.now())
    await tries.clear(limitKeys)
    await d.changed(deviceId, previous, saved)
    return c.json({ ok: true, key: saved })
  })

  app.delete(KEY_PATH, async (c) => {
    const deviceId = c.get('device').id
    const previous = await d.keys.get(deviceId)
    await d.keys.remove(deviceId)
    await d.changed(deviceId, previous, null)
    return c.json({ ok: true, key: null })
  })

  return app
}
