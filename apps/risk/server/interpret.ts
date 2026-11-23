// A spoken or typed command -> an intent. The rule parser decides first; only when it cannot
// read the phrase does the AI fallback (OpenRouter FAST_MODEL) map it to the same four
// commands, as strict JSON that is validated again here. The AI never places anything: its
// answer becomes a confirm card like any other.
import { FAST_MODEL, type OpenRouter } from '@headsup/server/openrouter'
import { parseCommand, validIntent, type Parsed } from '../shared/commands'
import type { Intent } from '../shared/types'

export type Reading = Parsed & { readonly via: 'rules' | 'ai' }

const SYSTEM = [
  'You map a trader\'s short spoken command to JSON for a trading app. The app can only reduce a position.',
  'Reply with one JSON object: {"action": "close" | "stop" | "take_profit" | "cancel" | "none", "fraction": number or null, "price": number or null, "symbol": string or null}.',
  'close: fraction of the position to close, between 0 and 1 (half = 0.5, all = 1).',
  'stop: a stop-loss price. take_profit: a take-profit price. Prices are plain numbers (58500, not "58.5k").',
  'If the command is anything else, unclear, or asks to buy, open or add, use "none". Never guess a price.',
].join(' ')

function fromAi(text: string): { intent: Intent; symbol: string | null } | null {
  let json: { action?: unknown; fraction?: unknown; price?: unknown; symbol?: unknown }
  try {
    json = JSON.parse(text.replace(/^```(json)?|```$/g, '').trim()) as typeof json
  } catch {
    return null
  }
  const kind = json.action === 'take_profit' ? 'takeProfit' : json.action
  const intent = validIntent({ kind, fraction: json.fraction, price: json.price })
  if (!intent) return null
  const symbol = typeof json.symbol === 'string' && /^[A-Za-z]{2,10}$/.test(json.symbol) ? json.symbol.toUpperCase() : null
  return { intent, symbol }
}

/**
 * May the AI fallback read this phrase? Not when the rules read it, and not when they only need one
 * more detail ("Stop at what price?", "Close half or close all?"): the AI must not invent the
 * missing number. The voice eval found why the size counts too: "sell 10 ETH" heard as "sell 10f",
 * and "close 200%", both became close all through the AI.
 */
export function aiMayDecide(rules: Parsed): boolean {
  return !rules.ok && rules.reason !== 'empty' && rules.reason !== 'needs-price' && rules.reason !== 'needs-amount'
}

export async function interpret(text: string, symbols: readonly string[], ai: OpenRouter | null): Promise<Reading> {
  const rules = parseCommand(text, symbols)
  if (!aiMayDecide(rules) || !ai) return { ...rules, via: 'rules' }
  const answer = await ai.chat(
    [
      { role: 'system', content: SYSTEM },
      { role: 'user', content: `Symbols in this session: ${symbols.join(', ') || 'none'}. Command: ${text.slice(0, 300)}` },
    ],
    { model: FAST_MODEL, json: true, maxTokens: 120, temperature: 0 },
  )
  if (!answer.ok) return { ...rules, via: 'rules' }
  const read = fromAi(answer.text)
  if (!read) return { ...rules, via: 'rules' }
  const symbol = read.symbol && symbols.map((s) => s.toUpperCase()).includes(read.symbol) ? read.symbol : null
  return { ok: true, intent: read.intent, symbol, via: 'ai' }
}
