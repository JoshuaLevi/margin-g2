import { describe, expect, it } from 'vitest'
import { describeIntent, findNumbers, normalize, parseCommand, validIntent } from '../shared/commands'
import { interpret } from '../server/interpret'
import type { OpenRouter } from '@headsup/server/openrouter'

const SYMBOLS = ['BTC', 'ETH']
const intentOf = (text: string) => {
  const r = parseCommand(text, SYMBOLS)
  return r.ok ? r.intent : r.reason
}

describe('rule parser: the four core commands', () => {
  it('close half and close all, in the ways people say them', () => {
    for (const t of ['close half', 'Close half.', 'sell half', 'cut it in half', 'close 50%', 'close fifty percent', 'reduce by half']) expect(intentOf(t)).toEqual({ kind: 'close', fraction: 0.5 })
    for (const t of ['close all', 'close everything', 'sell it all', 'close the position', 'exit the whole thing', 'flatten everything']) expect(intentOf(t)).toEqual({ kind: 'close', fraction: 1 })
    expect(intentOf('close 25%')).toEqual({ kind: 'close', fraction: 0.25 })
    expect(intentOf('close a quarter')).toEqual({ kind: 'close', fraction: 0.25 })
  })

  it('stop at <price> with digits, commas, k and words', () => {
    for (const t of ['stop at 58,500', 'stop at 58500', 'Stop loss at $58,500.', 'set a stop at 58.5k', 'move my stop to 58500', 'stop at fifty eight thousand five hundred', 'stop at 58 thousand 500']) {
      expect(intentOf(t)).toEqual({ kind: 'stop', price: 58_500 })
    }
    expect(intentOf('stop at 1,681.50')).toEqual({ kind: 'stop', price: 1681.5 })
  })

  it('take profit at <price>', () => {
    for (const t of ['take profit at 64,000', 'take-profit at 64000', 'TP at 64k', 'take profit at sixty four thousand', 'target 64000']) expect(intentOf(t)).toEqual({ kind: 'takeProfit', price: 64_000 })
  })

  it('reads the symbol when one is named', () => {
    const r = parseCommand('close half of my bitcoin', SYMBOLS)
    expect(r.ok && r.symbol).toBe('BTC')
    const e = parseCommand('stop ETH at 1,850', SYMBOLS)
    expect(e.ok && e.intent).toEqual({ kind: 'stop', price: 1850 })
    expect(e.ok && e.symbol).toBe('ETH')
  })

  it('asks again whenever it is unclear, and never guesses a missing number', () => {
    expect(parseCommand('', SYMBOLS)).toMatchObject({ ok: false, reason: 'empty' })
    expect(parseCommand('close', SYMBOLS)).toMatchObject({ ok: false, reason: 'needs-amount', message: 'Close half or close all?' })
    expect(parseCommand('stop', SYMBOLS)).toMatchObject({ ok: false, reason: 'needs-price' })
    expect(parseCommand('take profit', SYMBOLS)).toMatchObject({ ok: false, reason: 'needs-price' })
    expect(parseCommand('what is the weather', SYMBOLS)).toMatchObject({ ok: false, reason: 'unclear' })
    expect(parseCommand("don't close anything", SYMBOLS)).toMatchObject({ ok: false, reason: 'unclear' })
    expect(parseCommand('buy more bitcoin', SYMBOLS)).toMatchObject({ ok: false, reason: 'unclear' })
    expect(parseCommand('stop at 5 percent', SYMBOLS)).toMatchObject({ ok: false, reason: 'needs-price' })
  })

  it('cancel', () => {
    for (const t of ['cancel', 'never mind', 'no']) expect(intentOf(t)).toEqual({ kind: 'cancel' })
  })

  it('normalizes and finds numbers', () => {
    expect(normalize('Stop at $58,500.')).toBe('stop at 58500')
    expect(findNumbers('take profit at 64 k'.split(' ')).map((n) => n.value)).toEqual([64_000])
    expect(findNumbers('close 25 percent'.split(' '))[0]).toMatchObject({ value: 25, percent: true })
  })

  it('describes and validates intents', () => {
    expect(describeIntent({ kind: 'close', fraction: 0.5 })).toBe('close half')
    expect(describeIntent({ kind: 'close', fraction: 1 })).toBe('close all')
    expect(describeIntent({ kind: 'takeProfit', price: 64_000 })).toBe('take profit at 64000')
    expect(validIntent({ kind: 'close', fraction: 2 })).toBeNull()
    expect(validIntent({ kind: 'stop', price: -1 })).toBeNull()
    expect(validIntent({ kind: 'buy', price: 1 })).toBeNull()
    expect(validIntent({ kind: 'stop', price: 58_500 })).toEqual({ kind: 'stop', price: 58_500 })
  })
})

function fakeAi(answer: string, ok = true): OpenRouter & { calls: number } {
  const ai = {
    calls: 0,
    chat: async () => {
      ai.calls += 1
      return ok ? { ok: true as const, text: answer } : { ok: false as const, message: 'OpenRouter is busy, try again' }
    },
    transcribe: async () => ({ ok: true as const, text: '' }),
  }
  return ai
}

describe('interpret: rules first, AI only as a fallback', () => {
  it('never calls the AI when the rules read the command', async () => {
    const ai = fakeAi('{"action":"close","fraction":1}')
    expect(await interpret('close half', SYMBOLS, ai)).toMatchObject({ ok: true, intent: { kind: 'close', fraction: 0.5 }, via: 'rules' })
    expect(await interpret('stop', SYMBOLS, ai)).toMatchObject({ ok: false, reason: 'needs-price', via: 'rules' })
    expect(ai.calls).toBe(0)
  })

  it('a close whose size the rules cannot read is asked again: the AI never picks the size', async () => {
    // Found by the voice eval: "sell 10 ETH" heard as "sell 10f", and "close 200%", became close all.
    const ai = fakeAi('{"action":"close","fraction":1}')
    for (const heard of ['sell 10f', 'close 200%', 'close']) {
      expect(await interpret(heard, SYMBOLS, ai)).toMatchObject({ ok: false, reason: 'needs-amount', message: 'Close half or close all?', via: 'rules' })
    }
    expect(ai.calls).toBe(0)
  })

  it('maps an unusual phrase through the AI and validates its JSON', async () => {
    const ai = fakeAi('{"action":"close","fraction":0.5,"price":null,"symbol":"btc"}')
    expect(await interpret('lighten up by half on the coin', SYMBOLS, ai)).toMatchObject({ ok: true, intent: { kind: 'close', fraction: 0.5 }, symbol: 'BTC', via: 'ai' })
    expect(ai.calls).toBe(1)
  })

  it('asks again when the AI says none, answers nonsense, or fails', async () => {
    for (const ai of [fakeAi('{"action":"none"}'), fakeAi('not json'), fakeAi('{"action":"close","fraction":3}'), fakeAi('', false)]) {
      expect(await interpret('what about the moon', SYMBOLS, ai)).toMatchObject({ ok: false, via: 'rules' })
    }
    expect(await interpret('what about the moon', SYMBOLS, null)).toMatchObject({ ok: false, reason: 'unclear' })
  })
})
