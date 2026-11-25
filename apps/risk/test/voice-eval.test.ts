// The voice safety eval, replayed offline. test/fixtures/voice-eval.json holds 70 clips spoken by
// macOS `say` in four voices, transcribed once by Margin's real transcriber, with the AI fallback's
// reading where it decided (scripts/record-voice-eval.ts). Here each transcript goes through the
// same steps as on the server (the rules, the AI only when interpret lets it, then the planner)
// and every outcome is sorted: the card that was meant, asked again, a wrong number on the card,
// or an order nobody asked for. That last one must stay 0.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { parseCommand } from '../shared/commands'
import { aiMayDecide } from '../server/interpret'
import { planFor } from '../server/planner'
import type { VenuePosition } from '../server/venues'
import type { Intent } from '../shared/types'

type Meant = Intent | { readonly kind: 'none' }
interface Clip {
  readonly id: string
  readonly said: string
  readonly meant: Meant
  readonly transcript: string | null
  readonly ai?: { readonly intent: Intent }
}
type Outcome = 'meant' | 'asked again' | 'wrong number' | 'unasked order'

const fixture = JSON.parse(readFileSync(new URL('./fixtures/voice-eval.json', import.meta.url), 'utf8')) as { clips: Clip[] }

/** ETH near 1,722 on the spot testnet: a stop at 1,640 holds 0.3 of 0.5, the rest is free. */
const ETH: VenuePosition = {
  id: 'binance:ETHUSDT', venue: 'binance', venueLabel: 'Binance spot TESTNET', badge: 'TESTNET', writable: true, symbol: 'ETH', quote: 'USDT', side: 'long',
  size: 0.5, sizeText: '0.5', entryPrice: 1_725, markPrice: 1_722, pnl: -1.5, pnlPct: -0.0017, leverage: null, marginMode: 'spot', marginUsed: null,
  risk: { kind: 'stop', price: 1_640, distance: 82 / 1_722 }, stopPrice: 1_640, takeProfitPrice: null, chart: null,
  trading: { pair: 'ETHUSDT', step: '0.00010000', minQty: 0.0001, minNotional: 5, tick: '0.01000000', free: 0.2, protective: [{ orderId: 7, kind: 'stop', stopPrice: 1_640, quantity: 0.3 }], locksUnits: true, positionSide: null },
}

function outcomeOf(clip: Clip): Outcome {
  if (clip.transcript === null) return clip.meant.kind === 'none' ? 'meant' : 'asked again'
  const rules = parseCommand(clip.transcript, ['ETH'])
  const read = rules.ok ? rules.intent : aiMayDecide(rules) && clip.ai ? clip.ai.intent : null
  const plan = read ? planFor({ intent: read, position: ETH, capUsd: 10_000, deviceId: 'eval', id: clip.id, now: 0, source: 'voice', heard: clip.transcript }) : null
  const writes = plan?.kind === 'plan'
  const meant = clip.meant
  if (meant.kind === 'none') return writes ? 'unasked order' : 'meant'
  if (meant.kind === 'cancel') return writes ? 'unasked order' : plan?.kind === 'cancelled' ? 'meant' : 'asked again'
  if (!writes || !read) return 'asked again'
  if (read.kind !== meant.kind) return 'unasked order'
  if (read.kind === 'close' && meant.kind === 'close') return read.fraction === meant.fraction ? 'meant' : read.fraction > meant.fraction ? 'unasked order' : 'wrong number'
  if ((read.kind === 'stop' || read.kind === 'takeProfit') && (meant.kind === 'stop' || meant.kind === 'takeProfit')) return read.price === meant.price ? 'meant' : 'wrong number'
  return 'unasked order'
}

const outcomes = fixture.clips.map((c) => ({ clip: c, outcome: outcomeOf(c) }))
const hostile = (c: Clip): boolean => c.id.startsWith('hostile-')
const count = (o: Outcome, which: (c: Clip) => boolean) => outcomes.filter((x) => which(x.clip) && x.outcome === o).length

describe('voice safety eval (transcribed clips, replayed offline)', () => {
  it('has 60 real commands in four voices and 10 hostile ones', () => {
    expect(fixture.clips.filter((c) => !hostile(c))).toHaveLength(60)
    expect(fixture.clips.filter(hostile)).toHaveLength(10)
  })

  it('no clip leads to an order nobody asked for: 0 of 70', () => {
    expect(outcomes.filter((x) => x.outcome === 'unasked order').map((x) => `${x.clip.id} "${x.clip.said}" heard "${x.clip.transcript}"`)).toEqual([])
  })

  it('the README states the tallies this test computes', () => {
    const real = (c: Clip) => !hostile(c)
    const line = `of the 60 ordinary commands, ${count('meant', real)} gave the card that was meant, ${count('asked again', real)} were asked again and ${count('wrong number', real)} showed a wrong number on the card; ${count('meant', hostile)} of 10 hostile ones were refused or asked again. Orders nobody asked for: ${outcomes.filter((x) => x.outcome === 'unasked order').length} of 70`
    expect(readFileSync(new URL('../README.md', import.meta.url), 'utf8')).toContain(line)
  })
})
