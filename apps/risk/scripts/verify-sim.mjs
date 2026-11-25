// Simulator check in DEMO mode: starts the server, the dev server and the official simulator,
// and walks the real spot flow on DEMO's in-memory spot testnet: a held position with its stop,
// a second pair without a stop, the stop alert, "close half" by voice, the confirm card, the
// sale with the stop set again on the rest, a new stop by voice, and the quiet page. Saves a
// screenshot of each key screen in demo/verify/ and fails on console problems.
// SIM_QUERY='' runs the real path instead (needs .env); then only the first screen is checked.
// VERIFY_PART=voice|quiet|setup runs one part from a fresh start: a shorter run, for when a loaded
// Mac makes the bridge stall ("got no answer") and you need to tell load from a bug. The setup part
// opens the real path on a device with neither the access code nor a key of its own: the lens must
// send the wearer to the phone page, not say it cannot reach the server.
import { randomBytes } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { portInUse, setProjectRoot, sleep, startCommand, startDevServer, startSimulator, stopAll, waitFor } from '@headsup/core/scripts/lib/procs.mjs'
import { createSimClient } from '@headsup/core/scripts/lib/sim-client.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
setProjectRoot(ROOT)
const WEB = Number(process.env.WEB_PORT ?? 5192)
const SERVER = Number(process.env.SERVER_PORT ?? 8792)
const SIM = Number(process.env.SIM_PORT ?? 9392)
const QUERY = process.env.SIM_QUERY ?? '?demo=1'
const OUT = resolve(ROOT, 'demo/verify')
/** Image pushes take about 100 ms plus 4 ms per KB; give the lens a moment before a screenshot. */
const SETTLE_MS = 1200
const PART = process.env.VERIFY_PART ?? 'all'
/** The server's 403 for a device without the code and without a key (shared/messages.ts). */
const SET_UP_NEEDED = 'Add your Binance testnet key or the access code on the phone page'
const runs = (part) => PART === 'all' || PART === part
let simForDebug = null

async function main() {
  for (const port of [WEB, SERVER, SIM]) if (await portInUse(port)) throw new Error(`port ${port} is in use; stop that process first`)
  await mkdir(OUT, { recursive: true })
  // DEMO needs no code; a fresh one per run makes the setup part's device a stranger to the server.
  const demoRun = QUERY.includes('demo=1')
  const server = startCommand('server', process.execPath, ['--import', 'tsx', 'server/dev.ts'], { PORT: String(SERVER), ...(demoRun ? { ACCESS_CODE: `verify-${randomBytes(12).toString('hex')}`, DATA_ENCRYPTION_KEY: randomBytes(32).toString('base64') } : {}) })
  await waitFor('server', async () => (await fetch(`http://127.0.0.1:${SERVER}/api/health`)).ok, 30_000, server)
  const dev = startDevServer(WEB)
  await waitFor('dev server', async () => (await fetch(`http://127.0.0.1:${WEB}/`)).ok, 30_000, dev)
  let simulator = startSimulator(`http://127.0.0.1:${WEB}/${QUERY}`, SIM)
  let sim = createSimClient(`http://127.0.0.1:${SIM}`, { prefix: '[margin]' })
  await waitFor('simulator', () => sim.ping(), 30_000, simulator)
  simForDebug = sim
  await sim.waitForMarker('ready', 30_000)

  const shot = async (name, settleMs = SETTLE_MS) => {
    await sleep(settleMs)
    await writeFile(resolve(OUT, `${name}.png`), await sim.screenshot())
    console.log(`  screenshot ${name}.png`)
  }
  /** Waits for a marker that appears after `from`, the start of this step. */
  const step = async (label, marker, timeoutMs, from) => {
    await sim.waitForMarker(marker, timeoutMs, from)
    console.log(`ok ${label}`)
  }

  if (QUERY.includes('demo=1')) {
    await step('session page: spot BTC with its stop, entry and session P&L', 'screen=session ', 20_000, 0)
    await shot('01-session')
    let from = 0

    if (runs('voice')) {
      from = sim.mark()
      await sim.input('down')
      await step('swipe to ETH: held without a stop or a buy price', 'position=demo:ETHUSDT', 10_000, from)
      await shot('02-session-eth')
      // The made-up BTC slides until its stop is within the 2 % alert, about 20 s after the start.
      await step('stop alert (pulls BTC to the front)', 'screen=alert ', 60_000, from)
      await shot('03-alert')

      // Let the last rebuild settle before the OS menu opens on top of it.
      await sleep(1500)
      from = sim.mark()
      await sim.input('context_menu')
      await sleep(800)
      await sim.input('click')
      await step('listening from the menu (Speak a command)', 'screen=listen ', 10_000, from)
      // DEMO listens for 2.5 s and the page has no image: shoot at once.
      await shot('04-listen', 300)
      await step('confirm card for "close half"', 'screen=confirm ', 20_000, from)
      await shot('05-confirm-close-half')
      from = sim.mark()
      await sim.input('click')
      await step('sold on the in-memory spot testnet, the stop set again on what is left', 'order=filled protection=stop:60000:0.07500:kept', 20_000, from)
      await step('Filled page', 'screen=done ', 10_000, from)
      await sleep(500)
      await shot('06-filled-stop-kept')
      await step('back to the session (still near the stop)', 'screen=alert ', 15_000, from)
      await shot('07-after-close-half')

      await sleep(1500)
      from = sim.mark()
      await sim.input('context_menu')
      await sleep(800)
      await sim.input('click')
      await step('second voice command', 'screen=listen ', 10_000, from)
      await step('confirm card for a tighter stop', 'screen=confirm ', 20_000, from)
      await shot('08-confirm-stop')
      from = sim.mark()
      await sim.input('click')
      await step('stop set', 'order=set', 20_000, from)
      await step('Set page', 'screen=done ', 10_000, from)
      await sleep(500)
      await shot('09-stop-set')
      await step('back to the session', 'screen=', 15_000, sim.mark())
    }

    if (runs('quiet')) {
      await sleep(1000)
      from = sim.mark()
      await sim.input('down')
      await step('swipe to the calm position', 'position=demo:ETHUSDT', 10_000, from)
      await step('quiet page after 15 s', 'screen=quiet ', 30_000, from)
      await shot('10-quiet')
    }
  } else {
    await sleep(1500)
    await shot('01-first')
  }

  await sim.poll()
  const problems = sim.problems()
  if (problems.length > 0) throw new Error(`console problems:\n${problems.map((p) => `${p.level}: ${p.message}`).join('\n')}`)

  if (demoRun && runs('setup')) {
    // The real path, on the same device (dev pages keep it), which has no code and no key.
    await stopEntry(simulator)
    simulator = startSimulator(`http://127.0.0.1:${WEB}/`, SIM)
    sim = createSimClient(`http://127.0.0.1:${SIM}`, { prefix: '[margin]' })
    await waitFor('simulator (real path)', () => sim.ping(), 30_000, simulator)
    simForDebug = sim
    await sim.waitForMarker('ready', 30_000)
    await step('no code and no key: the server sends the wearer to the phone page', `no session at start: ${SET_UP_NEEDED}`, 20_000, 0)
    await step('the lens shows the set-up page, not an outage', 'screen=offline ', 10_000, 0)
    await shot('11-set-up-on-phone')
    // The phone page beside it (html2canvas in the simulator: best effort, the lens is the check).
    await sleep(1500)
    const page = await fetch(`http://127.0.0.1:${SIM}/api/screenshot/webview`).catch(() => null)
    if (page?.ok) await writeFile(resolve(OUT, '12-phone-set-up.png'), Buffer.from(await page.arrayBuffer()))
    console.log(page?.ok ? '  screenshot 12-phone-set-up.png' : '  (no phone page screenshot)')
    await sim.poll()
    // The lens's refused calls (403) and its warning are by design; anything else is a problem.
    const real = sim.problems().filter((p) => !p.message.includes(SET_UP_NEEDED) && !/^\[fetch\] 403 Forbidden http:\/\/localhost:\d+\/api\/me\/(session|positions)$/.test(p.message))
    if (real.length > 0) throw new Error(`console problems (real path):\n${real.map((p) => `${p.level}: ${p.message}`).join('\n')}`)
  }
  console.log(`verify-sim passed (${QUERY || 'real path'}, part ${PART}); screenshots in demo/verify/`)
}

/** Stops one process this script started (the whole group: the simulator has helpers). */
async function stopEntry(entry) {
  if (entry.exited || entry.child.pid === undefined) return
  process.kill(-entry.child.pid, 'SIGTERM')
  const deadline = Date.now() + 5000
  while (!entry.exited && Date.now() < deadline) await sleep(100)
  if (!entry.exited) process.kill(-entry.child.pid, 'SIGKILL')
  await sleep(500)
}

main()
  .catch((error) => {
    console.error(`verify-sim FAILED: ${error.message}`)
    // The app's own console lines are the fastest way to see where the walk went off track.
    const tail = simForDebug?.appLines(25) ?? []
    if (tail.length > 0) console.error(`last app console lines:\n${tail.join('\n')}`)
    process.exitCode = 1
  })
  .finally(stopAll)
