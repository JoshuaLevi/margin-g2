// What scripts/measure-latency.mjs and scripts/voice-log.ts compute, as plain functions for the
// tests. No imports: Node runs this file directly (type stripping), so it stays erasable
// TypeScript.

/** Percentile by nearest rank: the value at rank ceil(p/100 * n). With n = 3 the p95 is the slowest. */
export function percentile(values: readonly number[], p: number): number | null {
  if (values.length === 0) return null
  const sorted = [...values].sort((a, b) => a - b)
  const rank = Math.max(1, Math.ceil((p / 100) * sorted.length))
  return sorted[Math.min(rank, sorted.length) - 1]!
}

export interface Stat {
  readonly p50Ms: number | null
  readonly p95Ms: number | null
  readonly n: number
}

export const stat = (values: readonly number[]): Stat => ({ p50Ms: percentile(values, 50), p95Ms: percentile(values, 95), n: values.length })

/** One command in a measured run. Times are differences between two lens console entries. */
export interface Run {
  readonly said: string
  /** What the lens logged as heard (interpretation=... heard="..."), or null. */
  readonly heard: string | null
  readonly page: 'card' | 'notice'
  /** From the words leaving the lens (audio, or DEMO's scripted text) to the card or notice on the lens. */
  readonly commandToCardMs: number | null
  readonly answer: 'yes' | 'no' | null
  /** Binance's answer as the lens logged it: filled, set or failed; declined after a No. */
  readonly result: 'filled' | 'set' | 'failed' | 'declined' | null
  /** From the Yes being taken on the lens to the venue's answer on the lens. */
  readonly yesToResultMs: number | null
}

export interface Summary {
  readonly commandToCard: Stat
  readonly yesToFilled: Stat
  readonly yesToSet: Stat
  readonly commands: number
  readonly cards: number
  readonly heardAsSaid: number
  readonly yes: number
  readonly failed: number
}

export function summarize(runs: readonly Run[]): Summary {
  const times = (keep: (r: Run) => boolean, pick: (r: Run) => number | null) => runs.filter(keep).map(pick).filter((v): v is number => v !== null)
  return {
    commandToCard: stat(times((r) => r.page === 'card', (r) => r.commandToCardMs)),
    yesToFilled: stat(times((r) => r.result === 'filled', (r) => r.yesToResultMs)),
    yesToSet: stat(times((r) => r.result === 'set', (r) => r.yesToResultMs)),
    commands: runs.length,
    cards: runs.filter((r) => r.page === 'card').length,
    heardAsSaid: runs.filter((r) => r.heard !== null && sameCommand(r.said, r.heard)).length,
    yes: runs.filter((r) => r.answer === 'yes').length,
    failed: runs.filter((r) => r.result === 'failed').length,
  }
}

/** Lower case, words and digits only, "1,640" and "1 640" as 1640, "%" as "percent". */
export function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/%/g, ' percent')
    .replace(/(\d)[,\s](?=\d{3}\b)/g, '$1')
    .replace(/[^a-z0-9. ]/g, ' ')
    .replace(/\.(?!\d)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Did the words heard say the command that was meant? Same words, same numbers. */
export function sameCommand(said: string, heard: string): boolean {
  return normalize(said) === normalize(heard)
}

/** The value of heard="..." in an app console line, or null. */
export function heardIn(line: string): string | null {
  return /heard="([^"]*)"/.exec(line)?.[1] ?? null
}

/** One entry of Margin's actions log, as the store keeps it (newest first). */
export interface ActionEntry {
  readonly at: number
  readonly source: string
  readonly text: string
  readonly result: string
}

/** One spoken command of the real-voice series, without times. */
export interface SaidRow {
  readonly said: string
  /** The words Margin heard (a question back or a refusal), or the card it showed. */
  readonly margin: string
  readonly kind: 'card' | 'asked again' | 'refused' | 'other'
  /** Yes or No on the card, when there was one. */
  readonly tap: 'yes' | 'no' | 'timeout' | null
  readonly result: string
  /** For words heard: whether they were the words said. For a card: null (read the card). */
  readonly heardAsSaid: boolean | null
}

const unquote = (text: string): string | null => /^"(.*)"$/.exec(text)?.[1] ?? null

/**
 * Pairs the voice entries of an actions log (in the order they happened) with the list of what
 * was said. Each spoken command leaves one voice entry: the words heard when Margin asked again or
 * refused, or the card's question once the card got its Yes or No.
 */
export function saidAgainstLog(said: readonly string[], log: readonly ActionEntry[]): SaidRow[] {
  const voice = [...log].filter((e) => e.source === 'voice').sort((a, b) => a.at - b.at)
  return said.map((words, i) => {
    const e = voice[i]
    if (!e) return { said: words, margin: '-', kind: 'other', tap: null, result: 'no voice entry in the log', heardAsSaid: null }
    const heard = unquote(e.text)
    if (heard !== null) {
      const kind = e.result.startsWith('asked again') ? 'asked again' : e.result.startsWith('refused') ? 'refused' : 'other'
      return { said: words, margin: heard, kind, tap: null, result: e.result, heardAsSaid: sameCommand(words, heard) }
    }
    const tap = /^No on the lens/.test(e.result) ? 'no' : /not confirmed in time/.test(e.result) ? 'timeout' : 'yes'
    return { said: words, margin: e.text, kind: 'card', tap, result: e.result, heardAsSaid: null }
  })
}

/** Merges a newer read of the log into what was kept so far (the store keeps only the last 20). */
export function mergeLog(kept: readonly ActionEntry[], fresh: readonly ActionEntry[]): ActionEntry[] {
  const key = (e: ActionEntry) => `${e.at}|${e.source}|${e.text}|${e.result}`
  const seen = new Set(kept.map(key))
  return [...kept, ...fresh.filter((e) => !seen.has(key(e)))].sort((a, b) => b.at - a.at)
}
