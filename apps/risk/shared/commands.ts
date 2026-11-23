// Rule-based parser for the core voice commands. Deterministic, so the four commands the demo
// relies on never depend on a model: "close half", "close all", "stop at <price>",
// "take profit at <price>". Anything it cannot read with confidence comes back unclear and the
// lens asks again; the server may then try the AI fallback (server/interpret.ts).
import type { Intent } from './types'

export type Parsed =
  | { readonly ok: true; readonly intent: Intent; readonly symbol: string | null }
  | { readonly ok: false; readonly reason: 'empty' | 'unclear' | 'needs-price' | 'needs-amount'; readonly message: string }

const NAMES: Readonly<Record<string, string>> = { bitcoin: 'BTC', btc: 'BTC', ether: 'ETH', ethereum: 'ETH', eth: 'ETH', solana: 'SOL', sol: 'SOL' }

const UNITS: Readonly<Record<string, number>> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
}
const SCALES: Readonly<Record<string, number>> = { hundred: 100, thousand: 1000, k: 1000, grand: 1000, million: 1_000_000 }

export function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[“”"'`]/g, '')
    .replace(/(\d),(?=\d{3}\b)/g, '$1')
    .replace(/\$/g, ' ')
    .replace(/(\d)\s*%/g, '$1 percent')
    .replace(/(\d)k\b/g, '$1 k')
    .replace(/\b(usdt|usdc|usd|dollars?|bucks)\b/g, ' ')
    .replace(/-/g, ' ')
    .replace(/[^a-z0-9.\s]/g, ' ')
    .replace(/(?<!\d)\.|\.(?!\d)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

interface NumberToken {
  readonly value: number
  readonly start: number
  readonly end: number
  readonly percent: boolean
}

/** Numbers in a normalized token list: "58500", "58.5 k", "fifty eight thousand five hundred". */
export function findNumbers(tokens: readonly string[]): NumberToken[] {
  const out: NumberToken[] = []
  let i = 0
  while (i < tokens.length) {
    const t = tokens[i]!
    let value: number | null = null
    const start = i
    if (/^\d+(\.\d+)?$/.test(t)) {
      value = Number(t)
      i += 1
      while (i < tokens.length && SCALES[tokens[i]!] !== undefined && tokens[i] !== 'hundred') {
        const scale = SCALES[tokens[i]!]!
        value *= scale
        i += 1
        // "58 thousand 500" is one number.
        const rest = tokens[i]
        if (rest !== undefined && /^\d+$/.test(rest) && Number(rest) < scale) {
          value += Number(rest)
          i += 1
        }
      }
    } else if (UNITS[t] !== undefined) {
      let total = 0
      let current = 0
      while (i < tokens.length) {
        const w = tokens[i]!
        if (UNITS[w] !== undefined) current += UNITS[w]!
        else if (w === 'hundred') current = (current || 1) * 100
        else if (SCALES[w] !== undefined) {
          total += (current || 1) * SCALES[w]!
          current = 0
        } else if (w !== 'and') break
        i += 1
      }
      value = total + current
    } else {
      i += 1
      continue
    }
    const percent = tokens[i] === 'percent' || tokens[i] === 'per'
    if (percent) i += tokens[i] === 'per' && tokens[i + 1] === 'cent' ? 2 : 1
    out.push({ value, start, end: i, percent })
  }
  return out
}

const CLOSE_VERBS = /\b(close|sell|cut|reduce|exit|flatten|trim|dump|take off|get out)\b/
const STOP = /\b(stop loss|stop|sl)\b/
const TAKE_PROFIT = /\b(take profit|take profits|tp|profit target|target|take gains)\b/
const CANCEL = /^(cancel|never mind|nevermind|forget it|nothing|no|abort)\b/
const NEGATION = /\b(dont|do not|don t|never|not)\b/

function symbolOf(tokens: readonly string[], known: readonly string[]): string | null {
  const upper = new Set(known.map((s) => s.toUpperCase()))
  for (const t of tokens) {
    const mapped = NAMES[t] ?? t.toUpperCase()
    if (upper.has(mapped)) return mapped
  }
  return null
}

/** The price after "at", "to" or "@", else the last plain number. Percentages never count as prices. */
function priceIn(tokens: readonly string[], numbers: readonly NumberToken[]): number | null {
  const plain = numbers.filter((n) => !n.percent && n.value > 0)
  const anchored = plain.find((n) => ['at', 'to', 'of', 'is'].includes(tokens[n.start - 1] ?? ''))
  const pick = anchored ?? plain[plain.length - 1]
  return pick ? pick.value : null
}

function fractionIn(text: string, numbers: readonly NumberToken[]): number | null {
  if (/\b(half|fifty fifty)\b/.test(text)) return 0.5
  if (/\b(quarter)\b/.test(text)) return 0.25
  if (/\b(all|everything|whole|entire|full|fully|completely|it all|the position|position)\b/.test(text)) return 1
  const pct = numbers.find((n) => n.percent)
  if (pct && pct.value > 0 && pct.value <= 100) return pct.value / 100
  return null
}

const ASK = 'Say it again? Try "close half" or "stop at 58,500".'

export function parseCommand(raw: string, knownSymbols: readonly string[] = []): Parsed {
  const text = normalize(raw)
  if (text === '') return { ok: false, reason: 'empty', message: 'I heard nothing. Tap to try again.' }
  const tokens = text.split(' ')
  const numbers = findNumbers(tokens)
  const symbol = symbolOf(tokens, knownSymbols)

  if (CANCEL.test(text) && !CLOSE_VERBS.test(text)) return { ok: true, intent: { kind: 'cancel' }, symbol }
  // A negation is never guessed at: "don't close" must not become a close.
  if (NEGATION.test(text)) return { ok: false, reason: 'unclear', message: ASK }

  if (TAKE_PROFIT.test(text)) {
    const price = priceIn(tokens, numbers)
    if (price === null) return { ok: false, reason: 'needs-price', message: 'Take profit at what price?' }
    return { ok: true, intent: { kind: 'takeProfit', price }, symbol }
  }
  if (STOP.test(text) && !/\bstop (listening|it)\b/.test(text)) {
    const price = priceIn(tokens, numbers)
    if (price === null) return { ok: false, reason: 'needs-price', message: 'Stop at what price?' }
    return { ok: true, intent: { kind: 'stop', price }, symbol }
  }
  if (CLOSE_VERBS.test(text) || /^(half|all)\b/.test(text)) {
    const fraction = fractionIn(text, numbers)
    if (fraction === null) return { ok: false, reason: 'needs-amount', message: 'Close half or close all?' }
    return { ok: true, intent: { kind: 'close', fraction }, symbol }
  }
  return { ok: false, reason: 'unclear', message: ASK }
}

/** "close half", "close all", "close 25%", "stop at 58,500", "take profit at 64,000". */
export function describeIntent(intent: Intent): string {
  switch (intent.kind) {
    case 'close':
      return intent.fraction === 1 ? 'close all' : intent.fraction === 0.5 ? 'close half' : `close ${Math.round(intent.fraction * 100)}%`
    case 'stop':
      return `stop at ${intent.price}`
    case 'takeProfit':
      return `take profit at ${intent.price}`
    case 'cancel':
      return 'cancel'
  }
}

/** Strict check for intents that arrive as JSON (menu actions, the AI fallback). */
export function validIntent(value: unknown): Intent | null {
  const v = value as { kind?: unknown; fraction?: unknown; price?: unknown } | null
  if (!v || typeof v !== 'object') return null
  if (v.kind === 'cancel') return { kind: 'cancel' }
  if (v.kind === 'close' && typeof v.fraction === 'number' && v.fraction > 0 && v.fraction <= 1) return { kind: 'close', fraction: v.fraction }
  if ((v.kind === 'stop' || v.kind === 'takeProfit') && typeof v.price === 'number' && Number.isFinite(v.price) && v.price > 0) return { kind: v.kind, price: v.price }
  return null
}
