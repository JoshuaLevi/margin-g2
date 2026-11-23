import { describe, expect, it } from 'vitest'
import { createRenderer, planUpdate } from '@headsup/core/glasses/renderer'
import type { BridgePort } from '@headsup/core/glasses/bridge-port'
import { validateSpec } from '@headsup/core/screens/limits'
import type { ScreenSpec, TextSpec } from '@headsup/core/screens/spec'
import { drawSpark } from '../src/lens/spark'
import { TEXT_PRIORITY } from '../src/controller'
import { buildScreen, demoScript, examples, MENU_ITEMS, SPARK } from '../src/lens/screens'
import { fits, textWidth } from '../src/lens/fit'
import * as m from '../src/session/machine'
import { hlShort, planView, position, spotEth, T0, withData } from './lens-helpers'

const texts = (spec: ScreenSpec): TextSpec[] => spec.containers.filter((c): c is TextSpec => c.kind === 'text' && !c.capture)
const content = (spec: ScreenSpec, name: string): string => texts(spec).find((t) => t.name === name)?.content ?? ''

function expectValid(spec: ScreenSpec): void {
  expect(validateSpec(spec), spec.name).toEqual([])
  for (const t of texts(spec)) {
    if (t.height > 40) expect(textWidth(t.content), `${spec.name}.${t.name}`).toBeLessThan(2 * (t.width - 22))
    else expect(fits(t.content, t.width, t.padding), `${spec.name}.${t.name}: "${t.content}" (${Math.round(textWidth(t.content))} px in ${t.width})`).toBe(true)
  }
}

const alertBtc = () => position({ risk: { kind: 'liq', price: 59_100, distance: 0.018 }, markPrice: 60_180, pnl: -273, pnlPct: -0.587 })

function everyPage(): Array<[string, m.State, number]> {
  const session = withData([position(), hlShort(), spotEth()], {}, true)
  const alert = withData([alertBtc(), hlShort()], {}, true)
  const thinking = { ...session, mode: { kind: 'thinking' as const, heard: 'stop at 60,000', positionId: 'demo:BTC', startedAt: T0 } }
  const confirm = { ...session, mode: { kind: 'confirm' as const, plan: planView({ question: 'Take profit at 64,000 for 0.15 BTC on TESTNET?', note: 'Replaces your stop at 57,000 and take profit at 66,000' }), choice: 'yes' as const, shownAt: T0 } }
  const filled = { ...session, mode: { kind: 'done' as const, result: { kind: 'filled' as const, side: 'SELL' as const, quantity: '0.075', symbol: 'BTC', avgPrice: 60_180.25, notional: 4_513.5, quote: 'USDT', venueLabel: 'Binance DEMO', protection: [] }, startedAt: T0 } }
  const set = { ...session, mode: { kind: 'done' as const, result: { kind: 'set' as const, what: 'stop' as const, stopPrice: 59_900, quantity: '0.15', symbol: 'BTC', venueLabel: 'Binance TESTNET' }, startedAt: T0 } }
  const notice = { ...session, mode: { kind: 'notice' as const, title: 'Not possible', message: '15,000 USDT is over your cap of 10,000. Change the cap on the phone page.', heard: 'close everything right now please', retry: false, until: T0 + 5_000 } }
  return [
    ['session', session, T0 + 1_000],
    ['session-hl', m.onGesture(session, { type: 'swipe', dir: 'down' }, T0)[0], T0 + 1_000],
    ['session-spot', m.onGesture(session, { type: 'swipe', dir: 'up' }, T0)[0], T0 + 1_000],
    ['alert', alert, T0 + 1_000],
    ['alert-hl', withData([hlShort({ risk: { kind: 'liq', price: 3_000, distance: 0.0135 } })]), T0 + 1_000],
    ['quiet', session, T0 + 20_000],
    ['listen', { ...session, mode: { kind: 'listen', startedAt: T0, positionId: 'demo:BTC' } }, T0 + 1_000],
    ['thinking', thinking, T0 + 1_000],
    ['confirm', confirm, T0 + 2_000],
    ['sending', { ...session, mode: { kind: 'sending', plan: planView() } }, T0 + 2_000],
    ['filled', filled, T0 + 600],
    ['set', set, T0 + 600],
    ['notice', notice, T0 + 1_000],
    ['boot', m.initialState(false, T0), T0],
    ['offline', m.onDataError(m.initialState(false, T0), 'no connection to the Margin server'), T0],
    ['setup', withData([], { sources: [{ venue: 'binance', label: 'Binance TESTNET', configured: false, ok: false, message: 'Add the Binance testnet keys on the server (SETUP.md)' }, { venue: 'hyperliquid', label: 'Hyperliquid', configured: false, ok: false, message: 'Add a Hyperliquid address on the phone page' }] }), T0],
    ['empty', withData([], { sources: [{ venue: 'binance', label: 'Binance TESTNET', configured: true, ok: true, message: 'Nothing held in BTCUSDT, ETHUSDT' }] }), T0 + 4_000],
  ]
}

describe('lens pages', () => {
  it('every page passes the hardware limits and every text fits its box', () => {
    for (const [, state, now] of everyPage()) expectValid(buildScreen(state, now))
  })

  it('menu labels stay under the 20 characters the OS panel shows', () => {
    for (const item of MENU_ITEMS) expect(item.label.length).toBeLessThanOrEqual(20)
  })

  it('session: one position large, PnL with an arrow, the 20-cell meter, freshness, the badge', () => {
    const spec = buildScreen(withData([position(), hlShort()], {}, true), T0 + 4_000)
    expect(spec.name).toBe('session')
    expect(content(spec, 'head')).toBe('BTC LONG 0.15 · 20x · DEMO · 1/2')
    expect(content(spec, 'hero')).toBe('▼ -150 USDT -32.3%')
    expect(texts(spec).find((t) => t.name === 'hero')!.brightness).toBe(4)
    expect(content(spec, 'meter')).toBe('LIQ ██████━━━━━━━━━━━━━━ 3.1%')
    expect([...content(spec, 'meter')].filter((c) => c === '█' || c === '━')).toHaveLength(20)
    expect(content(spec, 'detail')).toBe('Liq 59,100 · Margin 465 USDT · now')
    expect(spec.containers.find((c) => c.kind === 'image')).toMatchObject({ name: 'spark', imageKey: 'spark-demo-btc-1', width: SPARK.width })
  })

  it('alert: the one number at brightness 4 and a single suggested action, without a rebuild', () => {
    const session = buildScreen(withData([position()]), T0 + 1_000)
    const alert = buildScreen(withData([alertBtc()]), T0 + 1_000)
    expect(alert.name).toBe('alert')
    expect(content(alert, 'hero')).toBe('LIQ 1.8% AWAY')
    expect(texts(alert).filter((t) => t.brightness === 4).map((t) => t.name)).toEqual(['hero'])
    // The tap's action, not advice: no "suggested" next to a one-tap sell.
    expect(content(alert, 'hint')).toBe('Tap: close half · Hold: menu')
    expect(planUpdate(session, alert).kind).toBe('upgrade')
    const ro = buildScreen(withData([hlShort({ risk: { kind: 'liq', price: 3_000, distance: 0.0135 } })]), T0)
    expect(content(ro, 'hint')).toBe('Read-only in Margin · Hold: menu')
    for (const spec of [alert, ro]) expect(texts(spec).map((t) => t.content).join(' ')).not.toMatch(/suggest/i)
  })

  it('futures: liquidation is the meter, the stop sits next to it in the detail line', () => {
    const spec = buildScreen(withData([position({ id: 'binance:BTCUSDT', venue: 'binance', venueLabel: 'Binance TESTNET', badge: 'TESTNET', stopPrice: 59_800, takeProfitPrice: 64_000 })]), T0 + 1_000)
    expect(content(spec, 'head')).toBe('BTC LONG 0.15 · 20x · TESTNET')
    expect(content(spec, 'detail')).toBe('Liq 59,100 · Stop 59,800 · Margin 465 USDT · now')
    const big = buildScreen(withData([position({ stopPrice: 59_800, marginUsed: 12_345.6, risk: { kind: 'liq', price: 159_100.5, distance: 0.05 } })]), T0 + 1_000)
    expect(fits(content(big, 'detail'), 576)).toBe(true)
  })

  it('spot: P&L since the session started, the stop as the risk line, and a nudge to set a stop', () => {
    const spec = buildScreen(withData([spotEth()]), T0 + 1_000)
    expect(content(spec, 'head')).toBe('ETH LONG 2 · spot · TESTNET')
    expect(content(spec, 'hero')).toBe('▲ +12.40 USDT this session')
    expect(content(spec, 'price')).toBe('Mark 1,700 · entry unknown')
    // No decimal point next to a thousands comma: whole prices from 1,000 up.
    expect(content(buildScreen(withData([spotEth({ markPrice: 2_960.14 })]), T0 + 1_000), 'price')).toBe('Mark 2,960 · entry unknown')
    expect(content(spec, 'meter')).toBe('No stop set · say "stop at 1,650"')
    expect(content(spec, 'detail')).toBe('Value 3,400 USDT · now')
    const stopped = buildScreen(withData([spotEth({ risk: { kind: 'stop', price: 1_650, distance: 0.0294 } })]), T0 + 1_000)
    expect(content(stopped, 'meter')).toMatch(/^STOP █{6}━{14} 2.9%$/)
  })

  it('spot with your own fills: entry, P&L against it, the stop distance in % and in USDT', () => {
    const btc = spotEth({ id: 'binance:BTCUSDT', symbol: 'BTC', size: 0.25, sizeText: '0.25', markPrice: 60_500, entryPrice: 59_200, entryPnl: 325, entryPnlPct: 0.022, pnl: 250, pnlPct: 0.0083, risk: { kind: 'stop', price: 57_000, distance: 0.0579, quantity: 0.25, amount: 875 } })
    const spec = buildScreen(withData([btc]), T0 + 1_000)
    expect(content(spec, 'hero')).toBe('▲ +250 USDT this session')
    expect(content(spec, 'price')).toBe('Entry 59,200 · ▲ +325')
    expect(content(spec, 'meter')).toMatch(/^STOP █{12}━{8} 5.8%$/)
    expect(content(spec, 'detail')).toBe('Stop 57,000 · -875 USDT if hit · Mark 60,500 · now')
    expectValid(spec)
    expect(examples(btc)).toBe('"stop at 59,900" · "close 25%"')
    expect(content(buildScreen(withData([{ ...btc, risk: { ...btc.risk, amount: 83.71 } }]), T0 + 1_000), 'detail')).toMatch(/^Stop 57,000 · -84 USDT if hit/)
    // A stop on part of the holding says so: the rest is not covered.
    const part = buildScreen(withData([{ ...btc, risk: { ...btc.risk, quantity: 0.1, amount: 350 } }]), T0 + 1_000)
    expect(content(part, 'detail')).toBe('Stop 57,000 on 0.1 of 0.25 · -350 USDT if hit · now')
    expectValid(part)
    // In the alert the session P&L moves under the distance.
    const alert = buildScreen(withData([{ ...btc, risk: { ...btc.risk, distance: 0.015 } }]), T0 + 1_000)
    expect([content(alert, 'hero'), content(alert, 'price')]).toEqual(['STOP 1.5% AWAY', '▲ +250 USDT this session'])
    expectValid(alert)
  })

  it('quiet: one small labelled corner value against the right edge, PnL or distance, plus DEMO in demo mode', () => {
    const quiet = buildScreen(withData([position()], {}, true), T0 + 16_000)
    expect(quiet.name).toBe('quiet')
    expect(texts(quiet).map((t) => [t.name, t.content.trim()])).toEqual([['corner', 'PnL -150'], ['demo', 'DEMO']])
    const corner = texts(quiet)[0]!
    // Pushed right with spaces (5 px each), inside the box with the usual spare.
    expect(corner.content).toMatch(/^ {5,}PnL/)
    expect(corner.x + corner.width).toBe(576)
    expect(fits(corner.content, corner.width)).toBe(true)
    expect(fits(` ${corner.content}`, corner.width)).toBe(false)
    const risk = buildScreen(withData([position()], { settings: { thresholdPct: 2, capUsd: 1, hlAddress: null, corner: 'risk' } }), T0 + 16_000)
    expect(texts(risk).map((t) => t.content.trim())).toEqual(['LIQ 3.1%'])
  })

  it('a far liquidation reads as ">50%", not "6842%"', () => {
    const far = position({ risk: { kind: 'liq', price: 33_945, distance: 68.42 } })
    expect(content(buildScreen(withData([far]), T0 + 1_000), 'meter')).toBe(`LIQ ${'█'.repeat(20)} >50%`)
    const quiet = buildScreen(withData([far], { settings: { thresholdPct: 2, capUsd: 1, hlAddress: null, corner: 'risk' } }), T0 + 16_000)
    expect(texts(quiet).map((t) => t.content.trim())).toEqual(['LIQ >50%'])
  })

  it('confirm card: destination and cap first, the question in plain words, Yes / No', () => {
    const state = { ...withData([position()]), mode: { kind: 'confirm' as const, plan: planView(), choice: 'yes' as const, shownAt: T0 } }
    const spec = buildScreen(state, T0 + 6_000)
    expect(content(spec, 'dest')).toBe('-> Binance DEMO · cap 10,000 USDT')
    expect(content(spec, 'q')).toBe('Close 0.075 BTC long on DEMO?')
    expect(content(spec, 'choice')).toMatch(/^> Yes\s+No$/)
    expect(content(spec, 'hint')).toBe('Swipe: choose · Tap: confirm · 14 s')
    const no = buildScreen({ ...state, mode: { ...state.mode, choice: 'no' } }, T0 + 6_000)
    expect(content(no, 'choice')).toMatch(/^\s+Yes\s+> No$/)
  })

  it('filled: the ring frames play, then the fill price', () => {
    const state = { ...withData([position()]), mode: { kind: 'done' as const, result: { kind: 'filled' as const, side: 'SELL' as const, quantity: '0.075', symbol: 'BTC', avgPrice: 60_180.25, notional: 4_513.5, quote: 'USDT', venueLabel: 'Binance DEMO', protection: [] }, startedAt: T0 } }
    const keys = [0, 170, 330, 500, 2_000].map((dt) => buildScreen(state, T0 + dt).containers.find((c) => c.kind === 'image'))
    expect(keys.map((k) => (k?.kind === 'image' ? k.imageKey : ''))).toEqual(['done-1', 'done-2', 'done-3', 'done-4', 'done-4'])
    const spec = buildScreen(state, T0 + 2_000)
    expect(content(spec, 'title')).toBe('Filled')
    expect(content(spec, 'l1')).toBe('Sold 0.075 BTC at 60,180')
  })

  it('filled after a partial close: the stop that covers the rest, or loudly the one that is not back', () => {
    const base = { kind: 'filled' as const, side: 'SELL' as const, quantity: '0.25', symbol: 'BTC', avgPrice: 60_000, notional: 15_000, quote: 'USDT', venueLabel: 'Binance spot TESTNET' }
    const kept = buildScreen({ ...withData([position()]), mode: { kind: 'done', result: { ...base, protection: [{ kind: 'stop', stopPrice: 57_000, quantity: '0.25000', ok: true }] }, startedAt: T0 } }, T0 + 2_000)
    expect(content(kept, 'l3')).toBe('Stop 57,000 kept on 0.25 BTC')
    expectValid(kept)
    const lost = buildScreen({ ...withData([position()]), mode: { kind: 'done', result: { ...base, protection: [{ kind: 'stop', stopPrice: 57_000, quantity: '0.25000', ok: false }] }, startedAt: T0 } }, T0 + 2_000)
    expect(texts(lost).find((t) => t.name === 'l3')).toMatchObject({ content: 'Stop 57,000 NOT set again', brightness: 4 })
    expectValid(lost)
    const plain = buildScreen({ ...withData([position()]), mode: { kind: 'done', result: { ...base, protection: [] }, startedAt: T0 } }, T0 + 2_000)
    expect(texts(plain).map((t) => t.name)).not.toContain('l3')
  })

  it('done pages with the live spot label are never cut, and fill prices from 1,000 up are whole', () => {
    const done = (result: Parameters<typeof m.onExecuted>[1] & { ok: true }) => m.onExecuted({ ...withData([position()]), mode: { kind: 'sending', plan: planView() } }, result, T0)[0]
    const set = buildScreen(done({ ok: true, result: { kind: 'set', what: 'stop', stopPrice: 1_670, quantity: '0.1909', symbol: 'ETH', venueLabel: 'Binance spot TESTNET' } }), T0 + 2_000)
    expect([content(set, 'l1'), content(set, 'l2')]).toEqual(['Stop at 1,670, 0.1909 ETH', 'Binance spot TESTNET'])
    const filled = buildScreen(done({ ok: true, result: { kind: 'filled', side: 'SELL', quantity: '0.09540000', symbol: 'ETH', avgPrice: 1_763.81, notional: 168.27, quote: 'USDT', venueLabel: 'Binance spot TESTNET', protection: [{ kind: 'stop', stopPrice: 1_670, quantity: '0.0955', ok: true }] } }), T0 + 2_000)
    expect([content(filled, 'l1'), content(filled, 'l2'), content(filled, 'l3')]).toEqual(['Sold 0.0954 ETH at 1,764', 'Binance spot TESTNET · ~168 USDT', 'Stop 1,670 kept on 0.0955 ETH'])
    const big = buildScreen(done({ ok: true, result: { kind: 'filled', side: 'SELL', quantity: '0.075', symbol: 'BTC', avgPrice: 61_068.4, notional: 4_580.13, quote: 'USDT', venueLabel: 'Binance spot TESTNET', protection: [] } }), T0 + 2_000)
    for (const spec of [set, filled, big]) {
      expectValid(spec)
      expect(texts(spec).filter((t) => t.content.endsWith('...')).map((t) => t.content)).toEqual([])
    }
  })

  it('confirm notes about what stays protected fit on one line', () => {
    for (const note of ['0.25 BTC left · stop 57,000 covers it', '0.12345 BTC left · stop 157,000 covers 0.1', 'TP 64,000 ends · stop 57,000 covers the rest', 'Covers 0.2 of 0.5: other orders hold the rest', '0.00005 BTC left · too small for a stop', 'Your stop keeps the other 0.1 BTC']) {
      const state = { ...withData([position()]), mode: { kind: 'confirm' as const, plan: planView({ note }), choice: 'yes' as const, shownAt: T0 } }
      expect(content(buildScreen(state, T0 + 1_000), 'note'), note).toBe(note)
    }
  })

  it('status pages: the step that matters at brightness 4, no repeated error, setup steps not cut off', () => {
    const boot = buildScreen(m.initialState(false, T0), T0)
    expect(texts(boot).filter((t) => t.brightness === 4).map((t) => t.content)).toEqual(['Connecting to the Margin server...'])
    const offline = buildScreen(m.onDataError(m.initialState(false, T0), 'Cannot reach the Margin server'), T0)
    expect(texts(offline).map((t) => t.content)).toEqual(["Can't reach the Margin server", 'localhost:8792', 'Retrying every 5 s', 'Tap: retry now · Hold: menu'])
    const slow = buildScreen(m.onDataError(m.initialState(false, T0), 'The Margin server did not answer'), T0)
    expect(texts(slow).map((t) => t.content)).toContain('The Margin server did not answer')
    const missing = (market: string) => [
      { venue: 'binance' as const, label: 'Binance TESTNET', configured: false, ok: false, message: `Add the Binance ${market} testnet keys on the server (SETUP.md)` },
      { venue: 'hyperliquid' as const, label: 'Hyperliquid', configured: false, ok: false, message: 'Add a Hyperliquid address on the phone page' },
    ]
    const setup = buildScreen(withData([], { sources: missing('futures') }), T0)
    expect(setup.name).toBe('setup')
    const lines = texts(setup).map((t) => t.content)
    expect(lines.join(' ')).toContain('Add the Binance futures testnet keys on the server (SETUP.md)'.split(' ').slice(-3).join(' '))
    expect(lines.filter((l) => l.endsWith('...'))).toEqual([])
    expect(lines).toContain('Add a Hyperliquid address on the phone page')
    expectValid(buildScreen(withData([], { sources: missing('spot') }), T0))
  })

  it('DEMO is on every page in demo mode', () => {
    for (const [name, state, now] of everyPage()) {
      if (!state.demo) continue
      const all = texts(buildScreen(state, now)).map((t) => t.content).join(' ')
      expect(all, name).toMatch(/DEMO/)
    }
  })

  it('the DEMO script says close half first, then a stop just under the price', () => {
    expect(demoScript(position(), 0)).toBe('close half')
    expect(demoScript(position({ markPrice: 60_180 }), 1)).toBe('stop at 59,600')
  })
})

describe('pacing and sparkline', () => {
  it('a poll that moves PnL, meter and detail reaches the lens one text per beat, hero first', async () => {
    const sent: string[] = []
    const bridge = {
      createStartUpPageContainer: async () => 0,
      rebuildPageContainer: async () => true,
      textContainerUpgrade: async (t: { containerName?: string }) => {
        sent.push(t.containerName ?? '')
        return true
      },
      updateImageRawData: async () => 0,
      shutDownPageContainer: async () => true,
    } as unknown as BridgePort
    const timers: Array<() => void> = []
    let clock = T0
    const renderer = createRenderer({ bridge, log: { info: () => undefined, warn: () => undefined, error: () => undefined }, loadImage: async () => new Uint8Array(), now: () => clock, startTimer: (fn) => (timers.push(fn), () => undefined), pace: { priority: TEXT_PRIORITY } })
    const a = buildScreen(withData([position()]), T0 + 1_000)
    await renderer.render(a)
    const moved = withData([position({ markPrice: 60_500, pnl: -225, pnlPct: -0.48, risk: { kind: 'liq', price: 59_100, distance: 0.0231 } })])
    const b = buildScreen(moved, T0 + 2_000)
    expect(planUpdate(a, b).kind).toBe('upgrade')
    await renderer.render(b)
    expect(sent).toEqual(['hero'])
    clock += 1_000
    // Fires the follow-up (the call timeouts in the list belong to calls that already answered).
    timers.splice(0).forEach((fn) => fn())
    await new Promise((resolve) => setTimeout(resolve, 10))
    expect(sent).toEqual(['hero', 'meter'])
  })

  it('draws a lit line with a dot, and the risk line only when it is near', () => {
    const near = drawSpark(SPARK.width, SPARK.height, [100, 101, 102, 101], 99)
    const far = drawSpark(SPARK.width, SPARK.height, [100, 101, 102, 101], 10)
    const lit = (r: { pixels: Uint8Array }) => r.pixels.filter((v) => v > 0).length
    expect(lit(far)).toBeGreaterThan(500)
    expect(lit(near)).toBeGreaterThan(lit(far))
    expect(lit(drawSpark(SPARK.width, SPARK.height, [1], null))).toBe(0)
  })
})
