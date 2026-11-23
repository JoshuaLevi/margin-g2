// Node.js entry for Vercel. packages/server/scripts/vercel-build.mjs bundles this file, the app
// and the @headsup workspace packages into one ES module (Build Output API), because Vercel does
// not compile the TypeScript sources that the workspace packages export. Vercel functions have
// no lasting disk: set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY, or the store falls back to
// /tmp and is lost between function instances.
import { handle } from '@hono/node-server/vercel'
import { accessNotice } from '@headsup/server/access'
import { storeFromEnv } from '@headsup/server/store'
import { createApp } from './app'

// Without a valid ACCESS_CODE every device route answers 503 (DEMO excepted); say so once in the function log.
const notice = accessNotice(process.env)
if (notice) console.warn(`[margin] ${notice}`)

export default handle(createApp({ store: storeFromEnv(process.env, '/tmp/risk-kv.json'), env: process.env, now: Date.now }))
