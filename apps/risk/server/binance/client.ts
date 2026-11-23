// Binance testnet REST client (USD-M futures or spot): HMAC SHA256 signing on the server,
// testnet hosts only. Signing is the same on both (developers.binance.com, "Signed endpoint
// security"): the signature is the hex HMAC SHA256 of the full query string with the API
// secret as key; the key travels in the X-MBX-APIKEY header; timestamp in milliseconds,
// recvWindow 5000. Parameters go in the query string, also for POST and DELETE.
import { createHmac } from 'node:crypto'
import { assertTestnetUrl } from './guard'

export interface BinanceKeys {
  readonly apiKey: string
  readonly apiSecret: string
}

export interface HttpResponse {
  readonly ok: boolean
  readonly status: number
  json(): Promise<unknown>
}

export type HttpFetch = (url: string, init: { method: string; headers: Record<string, string>; body?: string; signal?: AbortSignal }) => Promise<HttpResponse>

export const defaultFetch: HttpFetch = (url, init) => fetch(url, init)

export type Params = Readonly<Record<string, string | number | boolean | undefined>>

/** Query string in insertion order, URL-encoded; undefined values are left out. */
export function buildQuery(params: Params): string {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) if (value !== undefined) search.append(key, String(value))
  return search.toString()
}

export function signQuery(query: string, secret: string): string {
  return createHmac('sha256', secret).update(query).digest('hex')
}

export class BinanceError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: number | null,
    /** No answer came back: the request may or may not have reached Binance. */
    readonly noAnswer = false,
  ) {
    super(message)
    this.name = 'BinanceError'
  }
}

/** Binance: "Order does not exist." An order looked up by its client id was never placed. */
export const UNKNOWN_ORDER = -2013

/** Codes that mean the key, the secret or its permissions are wrong. */
const KEY_CODES = new Set([-2008, -2014, -2015, -1022])
const TIMESTAMP_CODE = -1021

export interface BinanceClient {
  publicGet<T>(path: string, params?: Params): Promise<T>
  signed<T>(method: 'GET' | 'POST' | 'DELETE', path: string, params?: Params): Promise<T>
  readonly base: string
}

export interface BinanceClientOptions {
  readonly keys: BinanceKeys | null
  /** A testnet origin from guard.ts; anything else throws NotTestnetError. */
  readonly base: string
  /** "/fapi/v1/time" on futures, "/api/v3/time" on spot. */
  readonly timePath: string
  readonly fetch?: HttpFetch
  readonly now?: () => number
  readonly recvWindow?: number
  readonly timeoutMs?: number
}

/** Removes anything that looks like our own key or secret from a message, to be sure. */
function scrub(text: string, keys: BinanceKeys | null): string {
  if (!keys) return text
  let out = text
  for (const secret of [keys.apiKey, keys.apiSecret]) if (secret.length >= 8) out = out.split(secret).join('***')
  return out
}

export function createBinanceClient(options: BinanceClientOptions): BinanceClient {
  const base = options.base.replace(/\/$/, '')
  assertTestnetUrl(base)
  const http = options.fetch ?? defaultFetch
  const now = options.now ?? Date.now
  const recvWindow = options.recvWindow ?? 5000
  const timeoutMs = options.timeoutMs ?? 8000
  const keys = options.keys
  /** Server time minus our clock, learned after a -1021 answer. */
  let offset = 0

  async function send<T>(method: string, url: string, headers: Record<string, string>): Promise<T> {
    assertTestnetUrl(url)
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    let response: HttpResponse
    try {
      response = await http(url, { method, headers, signal: controller.signal })
    } catch (error: unknown) {
      const aborted = (error as { name?: string })?.name === 'AbortError'
      throw new BinanceError(aborted ? 'Binance testnet did not answer' : 'Binance testnet could not be reached', 0, null, true)
    } finally {
      clearTimeout(timer)
    }
    const body = (await response.json().catch(() => null)) as { code?: unknown; msg?: unknown } | null
    if (!response.ok) {
      const code = typeof body?.code === 'number' ? body.code : null
      const msg = typeof body?.msg === 'string' ? body.msg : `HTTP ${response.status}`
      if (code !== null && KEY_CODES.has(code)) throw new BinanceError(`Binance testnet (${new URL(base).host}) refused the API key: check BINANCE_TESTNET_API_KEY and _SECRET, and that the key is for this testnet (SETUP.md)`, response.status, code)
      if (response.status === 429 || response.status === 418) throw new BinanceError('Binance testnet rate limit, slowing down', response.status, code)
      throw new BinanceError(scrub(`Binance testnet said: ${msg}`, keys), response.status, code)
    }
    return body as T
  }

  async function signedOnce<T>(method: 'GET' | 'POST' | 'DELETE', path: string, params: Params): Promise<T> {
    if (!keys) throw new BinanceError('Binance testnet keys are not set (BINANCE_TESTNET_API_KEY, BINANCE_TESTNET_API_SECRET)', 0, null)
    const query = buildQuery({ ...params, recvWindow, timestamp: Math.round(now() + offset) })
    const signature = signQuery(query, keys.apiSecret)
    return send<T>(method, `${base}${path}?${query}&signature=${signature}`, { 'X-MBX-APIKEY': keys.apiKey })
  }

  return {
    base,
    publicGet: <T>(path: string, params: Params = {}) => {
      const query = buildQuery(params)
      return send<T>('GET', `${base}${path}${query ? `?${query}` : ''}`, {})
    },
    async signed<T>(method: 'GET' | 'POST' | 'DELETE', path: string, params: Params = {}) {
      try {
        return await signedOnce<T>(method, path, params)
      } catch (error: unknown) {
        // A clock that drifted out of recvWindow: learn the server's time and try once more.
        if (!(error instanceof BinanceError) || error.code !== TIMESTAMP_CODE) throw error
        const { serverTime } = await send<{ serverTime: number }>('GET', `${base}${options.timePath}`, {})
        offset = serverTime - now()
        return signedOnce<T>(method, path, params)
      }
    },
  }
}
