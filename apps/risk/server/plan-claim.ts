// One confirm card, one order, also when two server instances answer two taps at the same moment.
// A Yes claims its plan by deleting it from the store and getting the deleted row back in the
// same statement, so of two racing requests exactly one gets the plan and the other gets nothing.
//
// - Supabase (deployed): PostgREST `DELETE /rest/v1/<table>?key=eq.<key>` with
//   `Prefer: return=representation`. Postgres runs that as DELETE ... RETURNING under a row lock:
//   a second DELETE waits, then finds the row gone and returns no rows.
// - File or memory store (one process on the Mac, and the tests): a per-key lock in this module,
//   shared by every app instance in the process, around get-then-delete.
//
// This could move to packages/server as `Store.take(key)` later; Margin keeps it here so the shared
// package stays untouched during the build week.
import type { Store } from '@headsup/server/store'

/** Deletes `key` and returns what it held, or null when another request got there first. */
export type ClaimPlan = <T>(key: string) => Promise<T | null>

type RestFetch = (url: string, init: { method: string; headers: Record<string, string> }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>

/** The same table rule as storeFromEnv in @headsup/server/store, so the claim and the store agree. */
export function supabaseTable(env: Readonly<Record<string, string | undefined>>): string {
  return env.SUPABASE_KV_TABLE?.trim() || 'kv'
}

export function supabaseClaim(url: string, serviceKey: string, table: string, fetcher: RestFetch = (u, i) => fetch(u, i)): ClaimPlan {
  const base = `${url.replace(/\/$/, '')}/rest/v1/${table}`
  const headers = { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, Prefer: 'return=representation' }
  return async <T>(key: string): Promise<T | null> => {
    const response = await fetcher(`${base}?key=eq.${encodeURIComponent(key)}`, { method: 'DELETE', headers })
    // The status only: an error body could echo the request, and the request carries the key.
    if (!response.ok) throw new Error(`store claim failed (${response.status})`)
    const rows = (await response.json()) as Array<{ value?: T }>
    return Array.isArray(rows) && rows.length > 0 ? (rows[0]!.value ?? null) : null
  }
}

/** Claims waiting on the same key, across every app instance in this process. */
const queues = new Map<string, Promise<unknown>>()

export function localClaim(store: Store): ClaimPlan {
  return async <T>(key: string): Promise<T | null> => {
    const before = queues.get(key) ?? Promise.resolve()
    const mine = before.then(async () => {
      const value = await store.get<T>(key)
      if (value !== null) await store.delete(key)
      return value
    })
    // The queue only orders claims; one that failed must not block the next.
    const tail = mine.catch(() => undefined)
    queues.set(key, tail)
    try {
      return await mine
    } finally {
      if (queues.get(key) === tail) queues.delete(key)
    }
  }
}

/** Supabase when the store is Supabase (deployed), the local lock otherwise; mirrors storeFromEnv. */
export function claimFromEnv(env: Readonly<Record<string, string | undefined>>, store: Store, fetcher?: RestFetch): ClaimPlan {
  const url = env.SUPABASE_URL?.trim()
  const key = env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  return url && key ? supabaseClaim(url, key, supabaseTable(env), fetcher) : localClaim(store)
}
