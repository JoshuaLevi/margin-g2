// Who may use Margin's real path. Two ways in:
//   - the access code of the deployment (typed once on the phone page): the server's shared
//     testnet account, for the jury and the demo;
//   - a Binance testnet key of the wearer's own (server/keys.ts): their own account, no code needed.
// DEMO (?demo=1) runs without either, on the made-up venue only. A locked server (Vercel without a
// valid ACCESS_CODE) stays locked for everyone: it fails closed.
import type { MiddlewareHandler } from 'hono'
import { ACCESS_LOCKED, ACCESS_PATH, type AccessGate } from '@headsup/server/access'
import { jsonError, type DeviceVars } from '@headsup/server/http'
import { SET_UP_NEEDED } from '../shared/messages'
import { KEY_PATH, type KeyStore, type StoredKey } from './keys'

export { SET_UP_NEEDED }

/**
 * How a request got in. `own`: the device's own key, never the shared account. `demo`: the made-up
 * venue only, no key and no user data. `ownKey` is the device's stored key (or null), read once here.
 */
export type GateVars = DeviceVars & { access: 'open' | 'admitted' | 'own' | 'demo'; ownKey: StoredKey | null }

export function requireAccessOrKey(gate: AccessGate, keys: KeyStore, options: { readonly demo: (c: Parameters<MiddlewareHandler>[0]) => boolean }): MiddlewareHandler<{ Variables: GateVars }> {
  return async (c, next) => {
    const device = c.get('device')
    if (!device) return jsonError(c, 401, 'unknown device: pair the glasses again')
    // The two places a device gets in: they answer before it has the code or a key.
    if (c.req.path === ACCESS_PATH || c.req.path === KEY_PATH) return next()
    const [verdict, ownKey] = await Promise.all([gate.check(device.id), keys.get(device.id)])
    c.set('ownKey', ownKey)
    if (verdict === 'open' || verdict === 'admitted') c.set('access', verdict)
    else if (verdict !== 'locked' && ownKey) c.set('access', 'own')
    else if (options.demo(c)) c.set('access', 'demo')
    else return verdict === 'locked' ? jsonError(c, 503, ACCESS_LOCKED) : jsonError(c, 403, SET_UP_NEEDED)
    await next()
  }
}
