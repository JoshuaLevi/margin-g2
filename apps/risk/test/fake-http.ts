// A recording fake for HttpFetch: routes by "METHOD host/path", answers with JSON.
import type { HttpFetch } from '../server/binance/client'

export interface Call {
  readonly method: string
  readonly url: URL
  readonly headers: Record<string, string>
  readonly body: string | undefined
}

export type Route = (call: Call) => { status?: number; body: unknown } | unknown

export function fakeHttp(routes: Record<string, Route>) {
  const calls: Call[] = []
  const fetch: HttpFetch = async (url, init) => {
    const parsed = new URL(url)
    const call: Call = { method: init.method, url: parsed, headers: init.headers, body: init.body }
    calls.push(call)
    const route = routes[`${init.method} ${parsed.host}${parsed.pathname}`]
    if (!route) return { ok: false, status: 404, json: async () => ({ code: -1, msg: `no fake for ${init.method} ${parsed.pathname}` }) }
    const answer = route(call) as { status?: number; body?: unknown } | undefined
    const shaped = answer && typeof answer === 'object' && 'body' in answer ? answer : { status: 200, body: answer }
    const status = shaped.status ?? 200
    return { ok: status >= 200 && status < 300, status, json: async () => structuredClone(shaped.body) }
  }
  return { fetch, calls }
}
