// A small key-value store for tokens, pairings, consent and alerts. Local development uses a
// JSON file; deployed (Vercel functions have no disk) uses a Supabase table through its REST
// API with the service role key, which stays on the server. Schema: sql/kv.sql.
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'

export interface Store {
  get<T = unknown>(key: string): Promise<T | null>
  set(key: string, value: unknown): Promise<void>
  delete(key: string): Promise<void>
  /** Keys that start with `prefix`, with their values. */
  list<T = unknown>(prefix: string): Promise<Array<{ key: string; value: T }>>
}

export function memoryStore(): Store {
  const data = new Map<string, unknown>()
  return {
    get: async <T>(key: string) => (data.has(key) ? (structuredClone(data.get(key)) as T) : null),
    set: async (key, value) => void data.set(key, structuredClone(value)),
    delete: async (key) => void data.delete(key),
    list: async <T>(prefix: string) => [...data.entries()].filter(([k]) => k.startsWith(prefix)).map(([key, value]) => ({ key, value: structuredClone(value) as T })),
  }
}

/** One JSON file, written atomically; fine for one developer's machine, not for serverless. */
export function fileStore(path: string): Store {
  let cache: Record<string, unknown> | null = null
  let writing: Promise<void> = Promise.resolve()
  const load = async (): Promise<Record<string, unknown>> => {
    if (cache) return cache
    try {
      cache = JSON.parse(await readFile(path, 'utf8')) as Record<string, unknown>
    } catch {
      cache = {}
    }
    return cache
  }
  const save = (data: Record<string, unknown>): Promise<void> => {
    writing = writing.then(async () => {
      await mkdir(dirname(path), { recursive: true })
      await writeFile(`${path}.tmp`, JSON.stringify(data, null, 2))
      await rename(`${path}.tmp`, path)
    })
    return writing
  }
  return {
    get: async <T>(key: string) => ((await load())[key] as T | undefined) ?? null,
    async set(key, value) {
      const data = await load()
      data[key] = value
      await save(data)
    },
    async delete(key) {
      const data = await load()
      delete data[key]
      await save(data)
    },
    list: async <T>(prefix: string) =>
      Object.entries(await load())
        .filter(([k]) => k.startsWith(prefix))
        .map(([key, value]) => ({ key, value: value as T })),
  }
}

type RestFetch = (url: string, init: { method: string; headers: Record<string, string>; body?: string }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown>; text(): Promise<string> }>

/** Supabase PostgREST on table `kv` (see sql/kv.sql). `url` is the project URL. */
export function supabaseStore(url: string, serviceKey: string, table = 'kv', fetcher: RestFetch = (u, i) => fetch(u, i)): Store {
  const base = `${url.replace(/\/$/, '')}/rest/v1/${table}`
  const headers = { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, 'Content-Type': 'application/json' }
  const check = async (response: { ok: boolean; status: number; text(): Promise<string> }, what: string) => {
    if (!response.ok) throw new Error(`store ${what} failed (${response.status})`)
  }
  return {
    async get<T>(key: string) {
      const response = await fetcher(`${base}?key=eq.${encodeURIComponent(key)}&select=value`, { method: 'GET', headers })
      await check(response, 'get')
      const rows = (await response.json()) as Array<{ value: T }>
      return rows[0]?.value ?? null
    },
    async set(key, value) {
      const response = await fetcher(base, { method: 'POST', headers: { ...headers, Prefer: 'resolution=merge-duplicates' }, body: JSON.stringify({ key, value, updated_at: new Date().toISOString() }) })
      await check(response, 'set')
    },
    async delete(key) {
      const response = await fetcher(`${base}?key=eq.${encodeURIComponent(key)}`, { method: 'DELETE', headers })
      await check(response, 'delete')
    },
    async list<T>(prefix: string) {
      const like = encodeURIComponent(`${prefix.replace(/[%_]/g, (c) => `\\${c}`)}*`)
      const response = await fetcher(`${base}?key=like.${like}&select=key,value`, { method: 'GET', headers })
      await check(response, 'list')
      return (await response.json()) as Array<{ key: string; value: T }>
    },
  }
}

/** File store locally, Supabase when SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are set. */
export function storeFromEnv(env: Readonly<Record<string, string | undefined>>, localPath: string): Store {
  const url = env.SUPABASE_URL?.trim()
  const key = env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  return url && key ? supabaseStore(url, key, env.SUPABASE_KV_TABLE?.trim() || 'kv') : fileStore(localPath)
}
