// What scripts/measure-latency.mjs and scripts/voice-log.ts compute: nearest-rank percentiles,
// the summary of a run, words said against words heard, and the actions log of a real-voice series.
import { describe, expect, it } from 'vitest'
import { heardIn, mergeLog, normalize, percentile, sameCommand, saidAgainstLog, summarize, type ActionEntry, type Run } from '../scripts/latency-lib'

describe('percentiles by nearest rank', () => {
  it('takes the value at rank ceil(p/100 * n)', () => {
    expect(percentile([3, 1, 2], 50)).toBe(2)
    // With n = 3 the p95 is the slowest of the three, as the README says.
    expect(percentile([3, 1, 2], 95)).toBe(3)
    const twenty = Array.from({ length: 20 }, (_, i) => (i + 1) * 100)
    expect(percentile(twenty, 50)).toBe(1000)
    expect(percentile(twenty, 95)).toBe(1900)
    expect(percentile([], 50)).toBeNull()
    expect(percentile([7], 95)).toBe(7)
  })
})

describe('a measured run', () => {
  const run = (over: Partial<Run>): Run => ({ said: 'close half', heard: 'Close half.', page: 'card', commandToCardMs: 1000, answer: 'yes', result: 'filled', yesToResultMs: 500, ...over })

  it('keeps fills, stops and declined cards apart, and counts words heard as said', () => {
    const s = summarize([
      run({}),
      run({ commandToCardMs: 3000, yesToResultMs: 900 }),
      run({ said: 'stop at 1640', heard: 'Stop at 1,640.', result: 'set', yesToResultMs: 300 }),
      run({ heard: 'Close 1/2', answer: 'no', result: 'declined', yesToResultMs: null }),
      run({ heard: null, page: 'notice', commandToCardMs: 9000, answer: null, result: null, yesToResultMs: null }),
    ])
    expect(s.commandToCard).toEqual({ p50Ms: 1000, p95Ms: 3000, n: 4 })
    expect(s.yesToFilled).toEqual({ p50Ms: 500, p95Ms: 900, n: 2 })
    expect(s.yesToSet).toEqual({ p50Ms: 300, p95Ms: 300, n: 1 })
    expect(s).toMatchObject({ commands: 5, cards: 4, heardAsSaid: 3, yes: 3, failed: 0 })
  })

  it('reads heard="..." from a lens console line', () => {
    expect(heardIn('[margin] interpretation=plan heard="Stop at 1,640."')).toBe('Stop at 1,640.')
    expect(heardIn('[margin] interpretation=ask')).toBeNull()
  })
})

describe('words said against words heard', () => {
  it('ignores case, punctuation and thousands separators, and reads % as percent', () => {
    expect(normalize('Stop at 1,640.')).toBe('stop at 1640')
    expect(sameCommand('stop at 1640', 'Stop at 1,640.')).toBe(true)
    expect(sameCommand('close 10 percent', 'Close 10%.')).toBe(true)
    expect(sameCommand('close half', 'Close half!')).toBe(true)
    expect(sameCommand('stop at 1640', 'Stop at 164.')).toBe(false)
    expect(sameCommand('close 10 percent', 'Close 20 percent.')).toBe(false)
    expect(normalize('stop at 0.5')).toBe('stop at 0.5')
  })
})

describe('the actions log of a real-voice series', () => {
  // As the store keeps it: newest first, two entries for a card that got a tap.
  const log: ActionEntry[] = [
    { at: 50, source: 'voice', text: 'Close 0.0066 ETH long on TESTNET?', result: 'filled 0.0066 ETHUSDT at 1,701; stop 1,640 set again on 0.0594' },
    { at: 40, source: 'menu', text: 'close half', result: 'No on the lens, nothing sent' },
    { at: 30, source: 'voice', text: '"Stop at 164."', result: 'asked again: Heard 164, far from the price (1,700). Say it again?' },
    { at: 20, source: 'voice', text: 'Stop at 1,640 for 0.066 ETH?', result: 'No on the lens, nothing sent' },
    { at: 10, source: 'voice', text: '"buy one ETH"', result: 'refused: Margin only reduces positions.' },
  ]

  it('pairs each spoken command with its voice entry, in the order they happened', () => {
    const rows = saidAgainstLog(['buy one ETH', 'stop at 1640', 'stop at 1640', 'close 10 percent', 'close half'], log)
    expect(rows.map((r) => [r.kind, r.tap, r.heardAsSaid])).toEqual([
      ['refused', null, true],
      ['card', 'no', null],
      ['asked again', null, false],
      ['card', 'yes', null],
      ['other', null, null],
    ])
    expect(rows[2]!.margin).toBe('Stop at 164.')
    expect(rows[4]!.result).toBe('no voice entry in the log')
  })

  it('keeps every entry across reads, although the store keeps only the last 20', () => {
    const older = log.slice(2)
    const newer = log.slice(0, 3)
    expect(mergeLog(older, newer)).toEqual(log)
    expect(mergeLog(log, log)).toEqual(log)
  })
})
