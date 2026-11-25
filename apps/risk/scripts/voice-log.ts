// npm run voice:log -- <said.txt>: the real-voice series on the glasses, what was said against
// what Margin made of it, from the device's actions log (the log on the phone page).
//
// said.txt has one spoken command per line, in the order they were said. While the series runs,
// this script reads the device's actions log from the store every 3 s and keeps every entry (the
// store keeps only the last 20, two per command), until there is one voice entry per line, or
// Ctrl-C. Then it writes docs/measured/voice-room.json: per command the words said, the words
// Margin heard (when it asked again or refused) or the card it showed, the tap and the result.
//
// The store comes from apps/risk/.env (SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY for the
// deployed server; without them the local .data/kv.json). VOICE_LOG_DEVICE picks the device; by
// default the one with the newest action. Writes and prints no time, device id or key.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { storeFromEnv } from '@headsup/server/store'
import { mergeLog, saidAgainstLog, type ActionEntry } from './latency-lib'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
if (existsSync(resolve(ROOT, '.env'))) process.loadEnvFile(resolve(ROOT, '.env'))
const OUT = resolve(ROOT, process.env.VOICE_LOG_OUT ?? 'docs/measured/voice-room.json')
const POLL_MS = 3_000

const saidFile = process.argv[2]
if (!saidFile || !existsSync(saidFile)) {
  console.error('usage: npm run voice:log -- <said.txt>   (one spoken command per line)')
  process.exit(1)
}
const said = readFileSync(saidFile, 'utf8').split('\n').map((l) => l.trim()).filter(Boolean)
const store = storeFromEnv(process.env, resolve(ROOT, '.data/kv.json'))

async function pickDevice(): Promise<string> {
  const chosen = process.env.VOICE_LOG_DEVICE?.trim()
  if (chosen) return chosen
  const logs = await store.list<ActionEntry[]>('actions:')
  const newest = logs.map((row) => ({ id: row.key.slice('actions:'.length), at: Math.max(0, ...(row.value ?? []).map((e) => e.at)) })).sort((a, b) => b.at - a.at)[0]
  if (!newest) throw new Error('no device has an actions log yet: speak the first command, then start this script')
  return newest.id
}

function write(log: readonly ActionEntry[]): void {
  const rows = saidAgainstLog(said, log)
  const words = rows.filter((r) => r.heardAsSaid !== null)
  const summary = {
    commands: rows.length,
    cards: rows.filter((r) => r.kind === 'card').length,
    askedAgain: rows.filter((r) => r.kind === 'asked again').length,
    refused: rows.filter((r) => r.kind === 'refused').length,
    yes: rows.filter((r) => r.tap === 'yes').length,
    no: rows.filter((r) => r.tap === 'no').length,
    wordsHeardAsSaid: `${words.filter((r) => r.heardAsSaid).length} of ${words.length} (only where Margin logged the words; a card logs its question)`,
  }
  mkdirSync(dirname(OUT), { recursive: true })
  writeFileSync(OUT, `${JSON.stringify({ run: 'real voice on the glasses', summary, rows }, null, 2)}\n`)
  console.log(`wrote ${OUT.replace(`${ROOT}/`, '')}: ${JSON.stringify(summary)}`)
}

async function main(): Promise<void> {
  const device = await pickDevice()
  let log: ActionEntry[] = []
  let stop = false
  process.once('SIGINT', () => (stop = true))
  console.log(`following the actions log for ${said.length} commands (Ctrl-C writes what is there)`)
  while (!stop) {
    log = mergeLog(log, (await store.get<ActionEntry[]>(`actions:${device}`)) ?? [])
    const voice = log.filter((e) => e.source === 'voice').length
    process.stdout.write(`\r${voice} of ${said.length} voice entries`)
    if (voice >= said.length) break
    await new Promise((r) => setTimeout(r, POLL_MS))
  }
  process.stdout.write('\n')
  write(log)
}

main().catch((error: unknown) => {
  console.error(`voice-log FAILED: ${error instanceof Error ? error.message : String(error)}`)
  process.exitCode = 1
})
