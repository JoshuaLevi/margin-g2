// npm run measure:latency: n commands through the official Even Hub simulator against a Margin
// server, timed on the lens's own clock (the `ts` of its console entries), with p50 and p95 by
// nearest rank. Writes docs/measured/latency.json.
//
//   command -> card   from the words leaving the lens (the audio upload, or in DEMO the scripted
//                     text) to the confirm card on the lens: transcription, parsing, planning, drawing
//   Yes -> FILLED     from the Yes taken on the lens to the fill coming back to it
//   Yes -> stop set   the same for a stop order
//
// MEASURE_MODE=demo (default): the local server with DEMO's in-memory spot testnet and made-up
// prices. DEMO has no microphone: the lens "hears" its scripted phrase (close half, then a stop
// 1 % under the price, in turn), so command -> card has no transcription in it. Nothing leaves the
// Mac, no key is needed, and the file says DEMO. It is not a number for the README.
//
// MEASURE_MODE=live: real voice. macOS `say` speaks MEASURE_PHRASE (default "close 10 percent")
// into a loopback device the simulator listens on (AUDIO_DEVICE / SAY_DEVICE, by default the
// Microsoft Teams loopback). The lens talks to MEASURE_API_URL (the deployed server) or, without
// it, to the local server with apps/risk/.env. The device must already be admitted (access code or
// its own key on the phone page, in the simulator window); the first page must be a position.
// It taps Yes only with MEASURE_CONFIRM=orders, and only when the words heard are the words said:
// every Yes is a real Binance spot TESTNET order. Without it every card gets No.
//
// MEASURE_N (default 20), WEB_PORT / SERVER_PORT / SIM_PORT (default 5292 / 8892 / 9492, so a dev
// setup on the usual ports is left alone). WEB_HOST (default 127.0.0.1) is the dev page's host: the
// simulator keeps a dev page's device per origin, so WEB_HOST=localhost WEB_PORT=5192 reuses the
// device that `npm run simulate` admitted on the phone page. Prints and writes no key, secret,
// device id or time of day.
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { portInUse, setProjectRoot, sleep, startCommand, startDevServer, stopAll, waitFor } from '@headsup/core/scripts/lib/procs.mjs'
import { createSimClient } from '@headsup/core/scripts/lib/sim-client.mjs'
import { heardIn, sameCommand, summarize } from './latency-lib.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
setProjectRoot(ROOT)
const MODE = (process.env.MEASURE_MODE ?? 'demo').trim().toLowerCase()
const N = Number(process.env.MEASURE_N ?? 20)
const PHRASE = process.env.MEASURE_PHRASE ?? 'close 10 percent'
const API = process.env.MEASURE_API_URL?.trim().replace(/\/$/, '') || null
const CONFIRM = process.env.MEASURE_CONFIRM === 'orders'
const WEB = Number(process.env.WEB_PORT ?? 5292)
const WEB_HOST = process.env.WEB_HOST?.trim() || '127.0.0.1'
const SERVER = Number(process.env.SERVER_PORT ?? 8892)
const SIM = Number(process.env.SIM_PORT ?? 9492)
const OUT = resolve(ROOT, process.env.MEASURE_OUT ?? 'docs/measured/latency.json')
/** The card ignores a tap in its first 0.7 s; read it a moment longer, as a wearer would. */
const READ_MS = 1500
/** Live: the microphone opens when the listen page is drawn, but the 5 s window counts from the tap. */
const MAX_STALL_MS = 2400
const VOICE = process.env.VOICE ?? 'Daniel'
const RATE = process.env.RATE ?? '170'

const require = createRequire(import.meta.url)
const simBinary = () => require.resolve(`@evenrealities/sim-${process.platform}-${process.arch}/bin/evenhub-simulator`)
let simForDebug = null

/** A loopback pair when there is one: `say` into it, the simulator listens on it. */
function audioRoute() {
  if (process.env.AUDIO_DEVICE || process.env.SAY_DEVICE) return { aid: process.env.AUDIO_DEVICE ?? null, say: process.env.SAY_DEVICE ?? null }
  const inputs = spawnSync(simBinary(), ['--list-audio-input-devices'], { encoding: 'utf8' }).stdout ?? ''
  const outputs = spawnSync('say', ['-a', '?'], { encoding: 'utf8' }).stdout ?? ''
  const loopIn = /(coreaudio:MSLoopbackDriverDevice_UID)/.exec(inputs)?.[1]
  const loopOut = /^\s*(\d+)\s+Microsoft Teams Audio/m.exec(outputs)?.[1]
  return loopIn && loopOut ? { aid: loopIn, say: loopOut } : { aid: null, say: null }
}

/** Speaks in English (the Mac's default voice may be Dutch); resolves when the phrase is said. */
const speak = (text, device) =>
  new Promise((done, fail) => {
    const child = spawn('say', [...(device ? ['-a', device] : []), '-v', VOICE, '-r', RATE, text], { stdio: 'ignore' })
    child.once('error', fail)
    child.once('exit', (code) => (code === 0 ? done() : fail(new Error(`say exited ${code}`))))
  })

const tsOf = (entry) => Number(entry.ts)

async function start(route) {
  const demo = MODE === 'demo'
  if (!demo && API) process.env.VITE_API_URL = API
  else {
    process.env.VITE_API_URL = `http://localhost:${SERVER}`
    // DEMO never needs a key, and must never write to a deployed store: a local file store only.
    const env = demo ? { PORT: String(SERVER), SUPABASE_URL: '', SUPABASE_SERVICE_ROLE_KEY: '', ACCESS_CODE: '' } : { PORT: String(SERVER) }
    const server = startCommand('server', process.execPath, ['--import', 'tsx', 'server/dev.ts'], env)
    await waitFor('server', async () => (await fetch(`http://127.0.0.1:${SERVER}/api/health`)).ok, 30_000, server)
  }
  const dev = startDevServer(WEB)
  await waitFor('dev server', async () => (await fetch(`http://127.0.0.1:${WEB}/`)).ok, 30_000, dev)
  const url = `http://${WEB_HOST}:${WEB}/${demo ? '?demo=1' : ''}`
  const simulator = startCommand('simulator', simBinary(), [url, '--automation-port', String(SIM), ...(route.aid ? ['--aid', route.aid] : ['--no-aid'])])
  const sim = createSimClient(`http://127.0.0.1:${SIM}`, { prefix: '[margin]' })
  await waitFor('simulator', () => sim.ping(), 30_000, simulator)
  simForDebug = sim
  await sim.waitForMarker('ready', 30_000)
  return sim
}

/**
 * Waits for a line after `from` that matches the RegExp; returns the console entry. Like the
 * shared waitForMarker, it nudges the simulator with a no-op long press every 4 s, because WebKit
 * freezes the page while the Mac screen is locked.
 */
async function waitLine(sim, re, timeoutMs, from) {
  const deadline = Date.now() + timeoutMs
  let nudged = Date.now()
  for (;;) {
    if (Date.now() - nudged > 4000) {
      nudged = Date.now()
      await sim.input('long_press').catch(() => undefined)
      await sim.input('long_press_release').catch(() => undefined)
    }
    await sim.poll()
    const hit = sim.seen.slice(from).find((e) => String(e.message).includes('[margin]') && re.test(String(e.message)))
    if (hit) return hit
    if (Date.now() > deadline) throw new Error(`no ${re} in the console within ${timeoutMs} ms`)
    await sleep(120)
  }
}

const found = (sim, from, text) => sim.seen.slice(from).find((e) => String(e.message).includes('[margin]') && String(e.message).includes(text))

/** Lets the last rebuild settle before the system menu opens on top of it (as verify-sim does). */
const settle = () => sleep(1500)

async function decline(sim) {
  await sim.input('down')
  await sleep(400)
  const from = sim.mark()
  await sim.input('click')
  await waitLine(sim, /plan cancelled/, 10_000, from)
}

/** One command: Speak a command from the menu, the words, the card, then Yes or No. */
async function command(sim, route, i) {
  const demo = MODE === 'demo'
  await settle()
  const from = sim.mark()
  await sim.input('context_menu')
  await sleep(800)
  await sim.input('click')
  const listening = await waitLine(sim, /\] listening/, 10_000, from)
  const listenPage = await waitLine(sim, /screen=listen /, 25_000, from)
  let said = null
  if (!demo) {
    if (tsOf(listenPage) - tsOf(listening) > MAX_STALL_MS) {
      // Too little of the window is left for the phrase: say nothing and decline whatever comes.
      const back = await waitLine(sim, /screen=(confirm|notice) /, 30_000, from)
      if (/screen=confirm /.test(back.message)) await sleep(READ_MS).then(() => decline(sim))
      return 'retry'
    }
    said = PHRASE
    await speak(PHRASE, route.say)
    await sleep(400)
    await sim.poll()
    // The lens may already have stopped by itself; a tap then could land on the card.
    if (!found(sim, from, 'voice sent')) await sim.input('click')
  }
  const answer = await waitLine(sim, /screen=(confirm|notice) /, 30_000, from)
  const startLine = found(sim, from, demo ? 'demo heard' : 'voice sent')
  const interpretation = found(sim, from, 'interpretation=')
  if (demo) said = /demo heard "([^"]*)"/.exec(String(startLine?.message ?? ''))?.[1] ?? null
  const heard = interpretation ? heardIn(String(interpretation.message)) : null
  const run = { said: said ?? '?', heard, page: /screen=confirm /.test(answer.message) ? 'card' : 'notice', commandToCardMs: startLine ? tsOf(answer) - tsOf(startLine) : null, answer: null, result: null, yesToResultMs: null }
  if (run.page !== 'card') {
    console.log(`${String(i + 1).padStart(2)} "${run.said}" -> notice (${heard ?? 'nothing heard'})`)
    await waitLine(sim, /screen=(session|alert|quiet) /, 30_000, from)
    return run
  }
  await sleep(READ_MS)
  // Live: a Yes only when asked for, and only for the words that were said.
  const yes = demo || (CONFIRM && heard !== null && sameCommand(said, heard))
  if (!yes) {
    await decline(sim)
    console.log(`${String(i + 1).padStart(2)} "${run.said}" heard "${heard}" -> card ${run.commandToCardMs} ms · No`)
    return { ...run, answer: 'no', result: 'declined' }
  }
  const at = sim.mark()
  await sim.input('click')
  const done = await waitLine(sim, /order=(filled|set|failed)/, 30_000, at)
  const confirmed = found(sim, at, 'order confirmed on the lens')
  const result = /order=(filled|set|failed)/.exec(done.message)[1]
  await waitLine(sim, /screen=(session|alert|quiet) /, 30_000, at)
  const out = { ...run, answer: 'yes', result, yesToResultMs: confirmed ? tsOf(done) - tsOf(confirmed) : null }
  console.log(`${String(i + 1).padStart(2)} "${out.said}" -> card ${out.commandToCardMs} ms · Yes -> ${result} ${out.yesToResultMs} ms`)
  return out
}

const fmt = (s) => (s.n === 0 ? '-' : `${(s.p50Ms / 1000).toFixed(2)} s | ${(s.p95Ms / 1000).toFixed(2)} s | ${s.n}`)

async function main() {
  if (!['demo', 'live'].includes(MODE)) throw new Error('MEASURE_MODE is demo or live')
  if (!(N >= 1 && N <= 50)) throw new Error('MEASURE_N is 1-50')
  if (MODE === 'live' && !API && !existsSync(resolve(ROOT, '.env'))) throw new Error('live without MEASURE_API_URL needs apps/risk/.env')
  for (const port of [WEB, SIM, ...(MODE === 'demo' || !API ? [SERVER] : [])]) if (await portInUse(port)) throw new Error(`port ${port} is in use; stop that process or pick another port`)
  const route = MODE === 'live' ? audioRoute() : { aid: null, say: null }
  if (MODE === 'live') console.log(`audio: simulator input ${route.aid ?? 'default microphone'}, say output ${route.say ?? 'default speakers'} · Yes ${CONFIRM ? 'on matching cards (real testnet orders)' : 'never (MEASURE_CONFIRM=orders to send)'}`)
  const sim = await start(route)
  const first = await waitLine(sim, /screen=(session|alert|quiet|setup|offline|empty) /, 30_000, 0)
  if (!/screen=(session|alert|quiet) /.test(first.message)) throw new Error(`the first page is ${/screen=(\w+)/.exec(first.message)[1]}, not a position: admit this device on the phone page first`)

  const runs = []
  let notices = 0
  for (let i = 0, tries = 0; i < N; tries += 1) {
    if (tries > N * 3) throw new Error('too many stalled attempts; the Mac may be under load')
    const run = await command(sim, route, i)
    if (run === 'retry') {
      console.log('   (the listen page came late; said nothing, trying again)')
      continue
    }
    runs.push(run)
    i += 1
    // DEMO always hears its scripted words: a notice there, or three in a row live, means the server stopped answering.
    notices = run.page === 'notice' ? notices + 1 : 0
    if (notices >= (MODE === 'demo' ? 1 : 3)) throw new Error(`the server stopped answering after ${runs.length} commands (${run.heard ?? 'nothing heard'}); nothing written`)
  }
  await sim.poll()
  const problems = sim.problems()
  const summary = summarize(runs)
  const demo = MODE === 'demo'
  const file = {
    run: demo ? 'DEMO' : 'live',
    note: demo
      ? 'DEMO run: the local Margin server with DEMO\'s in-memory spot testnet and made-up prices, in the Even Hub simulator. No microphone: the lens sends its scripted words as text, so command -> card has no transcription. Not a Binance number; the live run replaces it.'
      : `Live run: ${API ? 'the deployed server' : 'a local server'} and the Even Hub simulator, the phrase spoken by macOS say into the simulator's audio input, Binance spot testnet.`,
    measuredOn: 'the lens clock: the ts of the app console entries in the Even Hub simulator',
    percentiles: 'nearest rank',
    n: N,
    commandToCard: summary.commandToCard,
    yesToFilled: summary.yesToFilled,
    yesToSet: summary.yesToSet,
    counts: { commands: summary.commands, cards: summary.cards, heardAsSaid: demo ? null : summary.heardAsSaid, yes: summary.yes, failed: summary.failed },
    consoleProblems: problems.length,
    runs: runs.map((r) => ({ said: r.said, heard: r.heard, page: r.page, commandToCardMs: r.commandToCardMs, answer: r.answer, result: r.result, yesToResultMs: r.yesToResultMs })),
  }
  mkdirSync(dirname(OUT), { recursive: true })
  writeFileSync(OUT, `${JSON.stringify(file, null, 2)}\n`)
  console.log(`\n| ${demo ? 'DEMO run' : 'Measured'}, on the lens clock | p50 | p95 | n |\n| --- | --- | --- | --- |`)
  console.log(`| ${demo ? 'Command (scripted text) to card' : 'Voice to card'} | ${fmt(summary.commandToCard)} |`)
  console.log(`| Yes to FILLED | ${fmt(summary.yesToFilled)} |`)
  console.log(`| Yes to a stop set | ${fmt(summary.yesToSet)} |`)
  console.log(`\nwrote ${OUT.replace(`${ROOT}/`, '')}${problems.length ? ` · ${problems.length} console problems` : ''}`)
  if (summary.failed > 0 || problems.length > 0) process.exitCode = 1
}

main()
  .catch((error) => {
    console.error(`measure-latency FAILED: ${error.message}`)
    const tail = simForDebug?.appLines(25) ?? []
    if (tail.length > 0) console.error(`last app console lines:\n${tail.join('\n')}`)
    process.exitCode = 1
  })
  .finally(stopAll)
