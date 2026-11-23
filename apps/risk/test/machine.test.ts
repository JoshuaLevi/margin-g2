import { describe, expect, it } from 'vitest'
import { parseCommand } from '../shared/commands'
import * as m from '../src/session/machine'
import { hlShort, planView, position, response, T0, withData } from './lens-helpers'

const tap = { type: 'tap' } as const
const down = { type: 'swipe', dir: 'down' } as const

describe('session machine', () => {
  it('goes quiet after 15 s without input and any input only wakes it', () => {
    const s = withData([position(), hlShort()])
    expect(m.pageOf(s, T0 + 14_000)).toBe('session')
    expect(m.pageOf(s, T0 + 15_000)).toBe('quiet')
    const [woken, effects] = m.onGesture(s, tap, T0 + 20_000)
    expect(effects).toEqual([])
    expect(m.pageOf(woken, T0 + 20_000)).toBe('session')
  })

  it('swipes across Binance and Hyperliquid positions, both ways', () => {
    let s = withData([position(), hlShort()])
    expect(m.selected(s)?.id).toBe('demo:BTC')
    s = m.onGesture(s, down, T0 + 1)[0]
    expect(m.selected(s)?.id).toBe('hyperliquid:ETH')
    s = m.onGesture(s, down, T0 + 2)[0]
    expect(m.selected(s)?.id).toBe('demo:BTC')
    s = m.onGesture(s, { type: 'swipe', dir: 'up' }, T0 + 3)[0]
    expect(m.selected(s)?.id).toBe('hyperliquid:ETH')
  })

  it('enters the alert at the threshold, brings that position forward and stays awake', () => {
    let s = withData([hlShort(), position()])
    expect(m.selected(s)?.id).toBe('hyperliquid:ETH')
    const close = position({ risk: { kind: 'liq', price: 59_100, distance: 0.018 } })
    const [next, effects] = m.onData(s, response([hlShort(), close]), T0 + 30_000)
    s = next
    expect(effects).toEqual([{ type: 'log', message: 'alert on demo:BTC' }])
    expect(m.selected(s)?.id).toBe('demo:BTC')
    expect(m.pageOf(s, T0 + 60_000)).toBe('alert')
    // Hysteresis: 2.1 % is still an alert, 2.3 % clears it.
    s = m.onData(s, response([hlShort(), position({ risk: { kind: 'liq', price: 59_100, distance: 0.021 } })]), T0 + 31_000)[0]
    expect(s.alerting).toEqual(['demo:BTC'])
    s = m.onData(s, response([hlShort(), position({ risk: { kind: 'liq', price: 59_100, distance: 0.023 } })]), T0 + 32_000)[0]
    expect(s.alerting).toEqual([])
  })

  it('in an alert, a tap asks for the suggested close half; on read-only it explains', () => {
    const alert = withData([position({ risk: { kind: 'liq', price: 59_100, distance: 0.015 } })])
    const [thinking, effects] = m.onGesture(alert, tap, T0 + 1_000)
    expect(thinking.mode.kind).toBe('thinking')
    expect(effects).toEqual([{ type: 'plan', positionId: 'demo:BTC', intent: { kind: 'close', fraction: 0.5 }, source: 'alert' }])
    const ro = withData([hlShort({ risk: { kind: 'liq', price: 3_000, distance: 0.012 } })])
    const [notice, none] = m.onGesture(ro, tap, T0 + 1_000)
    expect(none).toEqual([])
    expect(notice.mode).toMatchObject({ kind: 'notice', title: 'Read-only' })
  })

  it('voice: tap listens, a second tap or 5 s stops, the answer becomes a confirm card', () => {
    let s = withData([position()])
    let effects: readonly m.Effect[]
    ;[s, effects] = m.onGesture(s, tap, T0 + 1_000)
    expect(s.mode.kind).toBe('listen')
    expect(effects).toEqual([{ type: 'listen', positionId: 'demo:BTC' }])
    expect(m.onTick(s, T0 + 3_000)[1]).toEqual([])
    expect(m.onTick(s, T0 + 6_000)[1]).toEqual([{ type: 'stopListening' }])
    expect(m.onGesture(s, tap, T0 + 2_000)[1]).toEqual([{ type: 'stopListening' }])
    s = m.onHeard(s, null, T0 + 2_000)
    s = m.onInterpretation(s, { kind: 'plan', heard: 'close half', plan: planView() }, T0 + 3_000)
    expect(s.mode).toMatchObject({ kind: 'confirm', choice: 'yes' })
    expect(m.pageOf(s, T0 + 3_000)).toBe('confirm')
  })

  it('confirm: swipe moves the choice, Yes executes, No cancels and says nothing was sent', () => {
    const confirm = m.onInterpretation({ ...withData([position()]), mode: { kind: 'thinking', heard: null, positionId: 'demo:BTC', startedAt: T0 } }, { kind: 'plan', heard: null, plan: planView() }, T0)
    const [no] = m.onGesture(confirm, down, T0 + 800)
    expect(no.mode).toMatchObject({ kind: 'confirm', choice: 'no' })
    const [cancelled, cancelEffects] = m.onGesture(no, tap, T0 + 900)
    expect(cancelled.mode).toMatchObject({ kind: 'notice', title: 'Cancelled', message: 'Nothing was sent.' })
    expect(cancelEffects).toEqual([{ type: 'cancelPlan', planId: 'p1', reason: 'no' }])
    const [sending, yes] = m.onGesture(confirm, tap, T0 + 900)
    expect(sending.mode.kind).toBe('sending')
    expect(yes).toEqual([{ type: 'execute', planId: 'p1' }])
    // Taps while sending do nothing: one card, one order.
    expect(m.onGesture(sending, tap, T0 + 1_000)[1]).toEqual([])
    const [done, doneEffects] = m.onExecuted(sending, { ok: true, result: { kind: 'filled', side: 'SELL', quantity: '0.075', symbol: 'BTC', avgPrice: 61_000, notional: 4_575, quote: 'USDT', venueLabel: 'Binance DEMO', protection: [] } }, T0 + 2_000)
    expect(done.mode.kind).toBe('done')
    expect(doneEffects).toEqual([{ type: 'celebrate' }, { type: 'refresh' }])
    expect(m.onTick(done, T0 + 2_000 + m.DONE_MS)[0].mode.kind).toBe('session')
    const [failed] = m.onExecuted(sending, { ok: false, message: 'Binance testnet said: Account has insufficient balance' }, T0 + 2_000)
    expect(failed.mode).toMatchObject({ kind: 'notice', title: 'Not placed' })
    // No answer: the order may have gone through, so the lens never says "Not placed".
    const [unknown] = m.onExecuted(sending, { ok: false, message: m.MAYBE_SENT, unknown: true }, T0 + 2_000)
    expect(unknown.mode).toMatchObject({ kind: 'notice', title: 'No answer', message: 'The order may have gone through. Check the phone page before you try again.' })
  })

  it('remembers where the Yes came from, from the card to the done page; no source, no field', () => {
    const confirm = m.onInterpretation({ ...withData([position()]), mode: { kind: 'thinking', heard: null, positionId: 'demo:BTC', startedAt: T0 } }, { kind: 'plan', heard: 'close half', plan: planView() }, T0)
    const filled = { kind: 'filled' as const, side: 'SELL' as const, quantity: '0.075', symbol: 'BTC', avgPrice: 61_000, notional: 4_575, quote: 'USDT', venueLabel: 'Binance DEMO', protection: [] }
    const [ring, effects] = m.onGesture(confirm, { type: 'tap', source: 'ring' }, T0 + 900)
    expect(ring.mode).toMatchObject({ kind: 'sending', via: 'ring' })
    expect(effects).toEqual([{ type: 'execute', planId: 'p1', via: 'ring' }])
    expect(m.onExecuted(ring, { ok: true, result: filled }, T0 + 2_000)[0].mode).toMatchObject({ kind: 'done', via: 'ring' })
    const [temple] = m.onGesture(confirm, { type: 'tap', source: 'right' }, T0 + 900)
    expect(m.onExecuted(temple, { ok: true, result: filled }, T0 + 2_000)[0].mode).toMatchObject({ kind: 'done', via: 'right' })
    const [plain, plainEffects] = m.onGesture(confirm, tap, T0 + 900)
    expect(plain.mode).not.toHaveProperty('via')
    expect(plainEffects).toEqual([{ type: 'execute', planId: 'p1' }])
  })

  it('a confirm card is armed only 700 ms after it appears: an earlier tap or swipe does nothing', () => {
    const shown = T0 + 5_000
    const confirm = m.onInterpretation({ ...withData([position()]), mode: { kind: 'thinking', heard: null, positionId: 'demo:BTC', startedAt: T0 } }, { kind: 'plan', heard: 'close half', plan: planView() }, shown)
    expect(m.ARM_MS).toBe(700)
    // A tap meant for "thinking" that lands just after the card appears is not a Yes.
    for (const at of [shown, shown + 300, shown + 699]) {
      const [same, effects] = m.onGesture(confirm, tap, at)
      expect(same.mode, `tap at +${at - shown} ms`).toMatchObject({ kind: 'confirm', choice: 'yes' })
      expect(effects).toEqual([])
      expect(m.onGesture(confirm, down, at)[0].mode).toMatchObject({ kind: 'confirm', choice: 'yes' })
    }
    const [sending, effects] = m.onGesture(confirm, tap, shown + 700)
    expect(sending.mode.kind).toBe('sending')
    expect(effects).toEqual([{ type: 'execute', planId: 'p1' }])
  })

  it('voice never confirms: nothing but a tap takes a card to sending', () => {
    const confirm = m.onInterpretation({ ...withData([position()]), mode: { kind: 'thinking', heard: null, positionId: 'demo:BTC', startedAt: T0 } }, { kind: 'plan', heard: 'close half', plan: planView() }, T0)
    const later = T0 + 5_000
    // A second transcript ("yes", or another plan) arriving while the card is up changes nothing.
    expect(m.onInterpretation(confirm, { kind: 'plan', heard: 'yes', plan: planView({ id: 'p2' }) }, later)).toBe(confirm)
    expect(m.onInterpretation(confirm, { kind: 'ask', heard: 'yes', message: 'Say it again?' }, later)).toBe(confirm)
    expect(m.onHeard(confirm, 'yes', later)).toBe(confirm)
    expect(m.onVoiceError(confirm, 'mic', later)).toBe(confirm)
    expect(m.onTick(confirm, later)).toEqual([confirm, []])
    // The words "yes" or "confirm" are not a command either.
    expect(parseCommand('yes', ['BTC']).ok).toBe(false)
    expect(parseCommand('confirm', ['BTC']).ok).toBe(false)
    expect(parseCommand('yes do it', ['BTC']).ok).toBe(false)
  })

  it('an unanswered card expires after 20 s and is cancelled on the server', () => {
    const confirm = { ...withData([position()]), mode: { kind: 'confirm' as const, plan: planView(), choice: 'yes' as const, shownAt: T0 } }
    const [expired, effects] = m.onTick(confirm, T0 + 20_000)
    expect(expired.mode).toMatchObject({ kind: 'notice', title: 'Not confirmed' })
    expect(effects).toEqual([{ type: 'cancelPlan', planId: 'p1', reason: 'timeout' }])
  })

  it('unclear speech asks again, and a tap on that notice listens again', () => {
    const thinking = { ...withData([position()]), mode: { kind: 'thinking' as const, heard: null, positionId: 'demo:BTC', startedAt: T0 } }
    const ask = m.onInterpretation(thinking, { kind: 'ask', heard: 'buy the dip', message: 'Say it again? Try "close half" or "stop at 58,500".' }, T0)
    expect(ask.mode).toMatchObject({ kind: 'notice', retry: true, heard: 'buy the dip' })
    const [again, effects] = m.onGesture(ask, tap, T0 + 1_000)
    expect(again.mode.kind).toBe('listen')
    expect(effects).toEqual([{ type: 'listen', positionId: 'demo:BTC' }])
  })

  it('menu: close half and close all work without voice; speak and refresh', () => {
    const s = withData([position()])
    expect(m.onGesture(s, { type: 'menu', itemId: m.MENU.closeAll }, T0)[1]).toEqual([{ type: 'plan', positionId: 'demo:BTC', intent: { kind: 'close', fraction: 1 }, source: 'menu' }])
    expect(m.onGesture(s, { type: 'menu', itemId: m.MENU.closeHalf }, T0)[1]).toEqual([{ type: 'plan', positionId: 'demo:BTC', intent: { kind: 'close', fraction: 0.5 }, source: 'menu' }])
    expect(m.onGesture(s, { type: 'menu', itemId: m.MENU.speak }, T0)[1]).toEqual([{ type: 'listen', positionId: 'demo:BTC' }])
    expect(m.onGesture(s, { type: 'menu', itemId: m.MENU.corner }, T0)[1]).toEqual([{ type: 'corner', corner: 'risk' }])
    // The menu still works when a tap-then-hold first started listening.
    const listening = m.onGesture(s, tap, T0)[0]
    expect(m.onGesture(listening, { type: 'menu', itemId: m.MENU.closeAll }, T0 + 500)[1]).toEqual([{ type: 'cancelListening' }, { type: 'plan', positionId: 'demo:BTC', intent: { kind: 'close', fraction: 1 }, source: 'menu' }])
  })

  it('keeps a failing venue on the lens as stale, and shows setup, empty and offline pages', () => {
    let s = withData([position(), hlShort()])
    s = m.onData(s, response([position()], { sources: [{ venue: 'demo', label: 'd', configured: true, ok: true, message: null }, { venue: 'hyperliquid', label: 'Hyperliquid', configured: true, ok: false, message: 'Hyperliquid did not answer' }] }), T0 + 10_000)[0]
    expect(m.positionsOf(s).map((p) => p.id)).toEqual(['demo:BTC', 'hyperliquid:ETH'])
    expect(s.freshAt).toEqual({ demo: T0 + 10_000, hyperliquid: T0 })
    const setup = withData([], { sources: [{ venue: 'binance', label: 'Binance TESTNET', configured: false, ok: false, message: 'Add keys' }] })
    expect(m.pageOf(setup, T0)).toBe('setup')
    expect(m.pageOf(withData([], { sources: [{ venue: 'binance', label: 'b', configured: true, ok: true, message: 'Nothing held' }] }), T0)).toBe('empty')
    expect(m.pageOf(m.onDataError(m.initialState(false, T0), 'no connection'), T0)).toBe('offline')
    expect(m.pageOf(m.initialState(false, T0), T0)).toBe('boot')
  })
})
