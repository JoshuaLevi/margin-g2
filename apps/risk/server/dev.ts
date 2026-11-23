// Local server: loads .env (never committed), file store in .data/, port 8792.
import { existsSync } from 'node:fs'
import { serve } from '@hono/node-server'
import { accessNotice } from '@headsup/server/access'
import { storeFromEnv } from '@headsup/server/store'
import { createApp } from './app'

if (existsSync('.env')) process.loadEnvFile('.env')
const port = Number(process.env.PORT ?? 8792)
const app = createApp({ store: storeFromEnv(process.env, '.data/kv.json'), env: process.env, now: Date.now })
const notice = accessNotice(process.env)
if (notice) console.warn(`[margin] ${notice}`)
serve({ fetch: app.fetch, port }, () => console.log('[margin] server on http://localhost:' + port))
