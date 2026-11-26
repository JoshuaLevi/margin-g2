// npm run shot:pages: the public pages (/, /support, /privacy) at a 390 px phone width and a
// 1440 px desktop width, full length, in headless Chrome (scripts/shot-lib.mjs). Writes
// demo/verify/page-<name>-<width>.png and fails when a page scrolls sideways or has no h1.
// PAGES_BASE=https://... checks a deployed server; by default a local server on SERVER_PORT
// (default 8893) with no .env values: these pages show nothing from the environment except links.
// SHOT_WIDTHS=390 shoots one width.
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { portInUse, setProjectRoot, startCommand, stopAll, waitFor } from '@headsup/core/scripts/lib/procs.mjs'
import { fullPage, load, openChrome, widthOf } from './shot-lib.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
setProjectRoot(ROOT)
const SERVER = Number(process.env.SERVER_PORT ?? 8893)
const DEBUG = Number(process.env.CHROME_DEBUG_PORT ?? 9433)
const BASE = process.env.PAGES_BASE?.trim().replace(/\/$/, '') || null
const OUT = resolve(ROOT, 'demo/verify')
const WIDTHS = (process.env.SHOT_WIDTHS ?? '390,1440').split(',').map(Number).filter((w) => w >= 320)
const PAGES = [['/', 'page-home'], ['/support', 'page-support'], ['/privacy', 'page-privacy']]

async function main() {
  mkdirSync(OUT, { recursive: true })
  for (const port of [DEBUG, ...(BASE ? [] : [SERVER])]) if (await portInUse(port)) throw new Error(`port ${port} is in use`)
  let base = BASE
  if (!base) {
    // The links are examples, so the pages show every slot filled.
    const env = { PORT: String(SERVER), SUPABASE_URL: '', SUPABASE_SERVICE_ROLE_KEY: '', MARGIN_SUPPORT_URL: 'https://github.com/example/margin/issues', MARGIN_README_URL: 'https://github.com/example/margin#readme' }
    const server = startCommand('server', process.execPath, ['--import', 'tsx', 'server/dev.ts'], env)
    await waitFor('server', async () => (await fetch(`http://127.0.0.1:${SERVER}/api/health`)).ok, 30_000, server)
    base = `http://127.0.0.1:${SERVER}`
  }
  const chrome = await openChrome(DEBUG)
  let failed = 0
  try {
    for (const width of WIDTHS) {
      for (const [path, name] of PAGES) {
        await load(chrome.send, `${base}${path}`, width, width < 600 ? 844 : 900)
        const m = await widthOf(chrome.send)
        const file = `${name}-${width}.png`
        writeFileSync(resolve(OUT, file), await fullPage(chrome.send, width))
        const ok = m.inner === width && m.scroll <= width && m.h1
        if (!ok) failed += 1
        console.log(`${ok ? 'ok  ' : 'FAIL'} ${path} at ${width}: viewport ${m.inner} px, document ${m.scroll} px wide, h1 "${m.h1}" -> demo/verify/${file}`)
      }
    }
  } finally {
    await chrome.close()
  }
  if (failed > 0) throw new Error(`${failed} page(s) scroll sideways or have no h1`)
  console.log(`shot:pages passed: no horizontal scroll at ${WIDTHS.join(' and ')} px`)
}

main()
  .catch((error) => {
    console.error(`shot:pages FAILED: ${error.message}`)
    process.exitCode = 1
  })
  .finally(stopAll)
