// npm run check:setup: says which environment variables are set (never their values).
import { existsSync } from 'node:fs'
import { accessNotice } from '@headsup/server/access'
import { envReport } from '@headsup/server/env'
import { OPTIONAL_ENV, REQUIRED_ENV } from './env-list'

if (existsSync('.env')) process.loadEnvFile('.env')
const report = envReport(process.env, { required: REQUIRED_ENV, optional: OPTIONAL_ENV, pairs: [['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY']] })
for (const line of report.lines) console.log(line)
const notice = accessNotice(process.env)
if (notice) console.log(`WARNING  ${notice}`)
if (report.missing === 0) console.log('Next: npm run smoke:binance, smoke:hyperliquid, smoke:openrouter.')
process.exitCode = report.missing === 0 ? 0 : 1
