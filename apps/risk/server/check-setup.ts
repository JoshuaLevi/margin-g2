// npm run check:setup: says which environment variables are set (never their values).
import { existsSync } from 'node:fs'
import { accessNotice } from '@headsup/server/access'
import { envReport } from '@headsup/server/env'
import { hyperliquidEnabled } from './app'
import { HYPERLIQUID_ENV, OPTIONAL_ENV, REQUIRED_ENV } from './env-list'

if (existsSync('.env')) process.loadEnvFile('.env')
const withHyperliquid = hyperliquidEnabled(process.env)
const report = envReport(process.env, { required: REQUIRED_ENV, optional: withHyperliquid ? [...OPTIONAL_ENV, ...HYPERLIQUID_ENV] : OPTIONAL_ENV, pairs: [['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY']] })
for (const line of report.lines) console.log(line)
const notice = accessNotice(process.env)
if (notice) console.log(`WARNING  ${notice}`)
if (report.missing === 0) console.log(`Next: npm run smoke:binance, ${withHyperliquid ? 'smoke:hyperliquid, ' : ''}smoke:openrouter.`)
process.exitCode = report.missing === 0 ? 0 : 1
