// npm run shot:phone: the phone page (src/phone.ts) at a 390 px phone width, as a fresh device,
// in headless Chrome (scripts/shot-lib.mjs). Two states:
//   demo/verify/phone-setup-390.png  a server with an access code and own keys on: the key form
//                                    and the access code, before either is entered
//   demo/verify/phone-demo-390.png   DEMO (?demo=1): connections, settings, safety, actions
// It starts its own server (SERVER_PORT, default 8894, with a throwaway access code and data key,
// no .env values) and Vite (WEB_PORT, default 5292). Fails on sideways scroll, and when the actions
// log has entries: screenshots meant for the public never show the log with prices.
import { randomBytes } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { portInUse, setProjectRoot, startCommand, stopAll, waitFor } from '@headsup/core/scripts/lib/procs.mjs'
import { evaluate, fullPage, load, openChrome, waitInPage, widthOf } from './shot-lib.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
setProjectRoot(ROOT)
const SERVER = Number(process.env.SERVER_PORT ?? 8894)
const WEB = Number(process.env.WEB_PORT ?? 5292)
const DEBUG = Number(process.env.CHROME_DEBUG_PORT ?? 9434)
const OUT = resolve(ROOT, 'demo/verify')
const WIDTH = 390

const STATES = [
  { name: 'phone-setup-390', query: '?preview=phone', ready: 'document.querySelector("#binance-api-key") && document.querySelector("#access-code")', what: 'the key form and the access code' },
  { name: 'phone-demo-390', query: '?demo=1&preview=phone', ready: '[...document.querySelectorAll(".block h2")].some((h) => h.textContent === "Recent actions")', what: 'the DEMO settings and actions' },
]

async function main() {
  mkdirSync(OUT, { recursive: true })
  for (const port of [SERVER, WEB, DEBUG]) if (await portInUse(port)) throw new Error(`port ${port} is in use`)
  // Throwaway values, made here and never printed: the page needs a server that asks for a code
  // and can keep own keys, nothing more.
  const env = { PORT: String(SERVER), SUPABASE_URL: '', SUPABASE_SERVICE_ROLE_KEY: '', ACCESS_CODE: `shot-${randomBytes(12).toString('hex')}`, DATA_ENCRYPTION_KEY: randomBytes(32).toString('base64') }
  const server = startCommand('server', process.execPath, ['--import', 'tsx', 'server/dev.ts'], env)
  await waitFor('server', async () => (await fetch(`http://127.0.0.1:${SERVER}/api/health`)).ok, 30_000, server)
  const vite = resolve(dirname(createRequire(import.meta.url).resolve('vite/package.json')), 'bin/vite.js')
  const web = startCommand('dev server', process.execPath, [vite, '--port', String(WEB), '--strictPort'], { VITE_API_URL: `http://localhost:${SERVER}` })
  await waitFor('dev server', async () => (await fetch(`http://localhost:${WEB}/`)).ok, 30_000, web)

  const chrome = await openChrome(DEBUG)
  let failed = 0
  try {
    for (const state of STATES) {
      await load(chrome.send, `http://localhost:${WEB}/${state.query}`, WIDTH, 844)
      await waitInPage(chrome.send, state.ready, state.what)
      const m = await widthOf(chrome.send)
      const logged = await evaluate(chrome.send, 'document.querySelectorAll(".tape li").length')
      writeFileSync(resolve(OUT, `${state.name}.png`), await fullPage(chrome.send, WIDTH))
      const ok = m.inner === WIDTH && m.scroll <= WIDTH && logged === 0
      if (!ok) failed += 1
      console.log(`${ok ? 'ok  ' : 'FAIL'} ${state.what}: viewport ${m.inner} px, document ${m.scroll} px wide, ${logged} logged actions -> demo/verify/${state.name}.png`)
    }
  } finally {
    await chrome.close()
  }
  if (failed > 0) throw new Error(`${failed} state(s) scroll sideways or show logged actions`)
  console.log(`shot:phone passed: no horizontal scroll at ${WIDTH} px, no actions log in the shots`)
}

main()
  .catch((error) => {
    console.error(`shot:phone FAILED: ${error.message}`)
    process.exitCode = 1
  })
  .finally(stopAll)
