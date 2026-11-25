import { describe, expect, it } from 'vitest'
import { createRenderer, planUpdate } from '@headsup/core/glasses/renderer'
import type { BridgePort } from '@headsup/core/glasses/bridge-port'
import { validateSpec } from '@headsup/core/screens/limits'
import type { ScreenSpec, TextSpec } from '@headsup/core/screens/spec'
import { TEXT_PRIORITY } from '../src/controller'
import { ALERT_BORDER, buildScreen, CHART, demoScript, examples, HALF, MENU_ITEMS, pageChart } from '../src/lens/screens'
import { chartFor } from '../src/lens/chart'
import { DIM, LIT, MID } from '@headsup/core/art/shapes'
import { fits, textWidth } from '../src/lens/fit'
import * as m from '../src/session/machine'
import type { ExecResult } from '../shared/types'
import { candles, hlShort, planView, position, spotEth, T0, withData } from './lens-helpers'

const texts = (spec: ScreenSpec): TextSpec[] => spec.containers.filter((c): c is TextSpec => c.kind === 'text' && !c.capture)
const content = (spec: ScreenSpec, name: string): string => texts(spec).find((t) => t.name === name)?.content ?? ''

function expectValid(spec: ScreenSpec): void {
  expect(validateSpec(spec), spec.name).toEqual([])
  for (const t of texts(spec)) {
    if (t.height > 40) expect(textWidth(t.content), `${spec.name}.${t.name}`).toBeLessThan(2 * (t.width - 22))
    else expect(fits(t.content, t.width, t.padding), `${spec.name}.${t.name}: "${t.content}" (${Math.round(textWidth(t.content))} px in ${t.width})`).toBe(true)
  }
}

const alertBtc = (over: Parameters<typeof position>[0] = {}) => position({ risk: { kind: 'liq', price: 59_100, distance: 0.018 }, markPrice: 60_180, pnl: -273, pnlPct: -0.587, ...over })

function everyPage(): Array<[string, m.State, number]> {
  const session = withData([position(), hlShort(), spotEth()], {}, true)
  const alert = withData([alertBtc(), hlShort()], {}, true)
  const thinking = { ...session, mode: { kind: 'thinking' as const, heard: 'stop at 60,000', positionId: 'demo:BTC', startedAt: T0 } }
  const confirm = { ...session, mode: { kind: 'confirm' as const, plan: planView({ question: 'Take profit at 64,000 for 0.15 BTC on TESTNET?', note: 'Replaces your stop at 57,000 and take profit at 66,000' }), choice: 'yes' as const, shownAt: T0 } }
  const stopCard = { ...session, mode: { kind: 'confirm' as const, plan: planView({ kind: 'stop', level: 60_000, question: 'Stop at 60,000 for 0.15 BTC on DEMO?', detail: 'Stop-market sell · reduce-only · 1.6% below', note: 'Replaces your stop at 59,800' }), choice: 'yes' as const, shownAt: T0 } }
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
    ['stop-card', stopCard, T0 + 2_000],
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

  it('session: one position large, PnL with an arrow, the meter, freshness, the badge, the chart on the right', () => {
    const spec = buildScreen(withData([position(), hlShort()], {}, true), T0 + 4_000)
    expect(spec.name).toBe('session')
    expect(content(spec, 'head')).toBe('BTC LONG 0.15 · 20x · DEMO · 1/2')
    expect(content(spec, 'hero')).toBe('▼ -150 USDT -32.3%')
    expect(texts(spec).find((t) => t.name === 'hero')!.brightness).toBe(4)
    expect(content(spec, 'meter')).toBe('LIQ ██━━━━ 3.1%')
    expect([...content(spec, 'meter')].filter((c) => c === '█' || c === '━')).toHaveLength(6)
    expect(content(spec, 'detail')).toBe('Liq 59,100 · Margin 465 USDT · now')
    expect(spec.containers.find((c) => c.kind === 'image')).toMatchObject({ name: 'chart', x: 288, y: 44, width: 288, height: 128, imageKey: 'candles-demo-btc-1|s59100e62000' })
    expect(CHART).toEqual({ x: 288, y: 44, width: 288, height: 128 })
    // Hero, price and meter sit left of the chart; nothing sits under it (expectValid checks the overlap).
    expect(texts(spec).filter((t) => ['hero', 'price', 'meter'].includes(t.name)).map((t) => t.width)).toEqual([HALF, HALF, HALF])
    expectValid(spec)
  })

  it('alert: the one number at brightness 4 in a 3 px frame, and the one action under a tap', () => {
    const session = buildScreen(withData([position()]), T0 + 1_000)
    const alert = buildScreen(withData([alertBtc()]), T0 + 1_000)
    expect(alert.name).toBe('alert')
    expect(content(alert, 'hero')).toBe('LIQ 1.8% AWAY')
    expect(texts(alert).filter((t) => t.brightness === 4).map((t) => t.name)).toEqual(['hero'])
    // The tap's action, not advice: no "suggested" next to a one-tap sell.
    expect(content(alert, 'hint')).toBe('Tap: close half · Hold: menu')
    // The frame is part of the layout: entering the alert rebuilds the page once, nothing blinks.
    const framed = texts(alert).find((t) => t.name === 'hero')!
    expect(framed.border).toEqual(ALERT_BORDER)
    // Room for one 27 px line inside frame and padding, or the firmware adds a scroll bar.
    expect(framed.height - 2 * ALERT_BORDER.width - 2 * framed.padding).toBeGreaterThanOrEqual(27)
    expect(framed.y + framed.height).toBeLessThanOrEqual(texts(alert).find((t) => t.name === 'price')!.y)
    expect(ALERT_BORDER.width).toBe(3)
    expect(texts(session).find((t) => t.name === 'hero')!.border).toBeUndefined()
    expect(planUpdate(session, alert).kind).toBe('rebuild')
    expect(planUpdate(alert, buildScreen(withData([alertBtc({ pnl: -300 })]), T0 + 2_000)).kind).toBe('upgrade')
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
    // Beside the chart "this session" no longer fits: the first candidate that fits wins.
    expect(content(spec, 'hero')).toBe('▲ +12.40 USDT session')
    // Beside the chart the price line holds the mark; "entry unknown" moves to the full-width detail line.
    expect(content(spec, 'price')).toBe('Mark 1,700')
    // No decimal point next to a thousands comma: whole prices from 1,000 up.
    expect(content(buildScreen(withData([spotEth({ markPrice: 2_960.14 })]), T0 + 1_000), 'price')).toBe('Mark 2,960')
    expect(content(spec, 'meter')).toBe('No stop: "stop at 1,650"')
    expect(content(spec, 'detail')).toBe('Value 3,400 USDT · entry unknown · now')
    const stopped = buildScreen(withData([spotEth({ risk: { kind: 'stop', price: 1_650, distance: 0.0294 } })]), T0 + 1_000)
    expect(content(stopped, 'meter')).toBe('STOP ██━━━━ 2.9%')
  })

  it('spot with your own fills: entry, P&L against it, the stop distance in % and in USDT', () => {
    const btc = spotEth({ id: 'binance:BTCUSDT', symbol: 'BTC', size: 0.25, sizeText: '0.25', markPrice: 60_500, entryPrice: 59_200, entryPnl: 325, entryPnlPct: 0.022, pnl: 250, pnlPct: 0.0083, risk: { kind: 'stop', price: 57_000, distance: 0.0579, quantity: 0.25, amount: 875 } })
    const spec = buildScreen(withData([btc]), T0 + 1_000)
    expect(content(spec, 'hero')).toBe('▲ +250 USDT session')
    expect(content(spec, 'price')).toBe('Entry 59,200 · ▲ +325')
    expect(content(spec, 'meter')).toBe('STOP ███━━━ 5.8%')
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
    expect([content(alert, 'hero'), content(alert, 'price')]).toEqual(['STOP 1.5% AWAY', '▲ +250 USDT session'])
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
    expect(content(buildScreen(withData([far]), T0 + 1_000), 'meter')).toBe(`LIQ ${'█'.repeat(6)} >50%`)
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

  it('filled without candles (and Set): the ring frames play, then the fill price', () => {
    const state = { ...withData([position({ chart: null })]), mode: { kind: 'done' as const, result: { kind: 'filled' as const, side: 'SELL' as const, quantity: '0.075', symbol: 'BTC', avgPrice: 60_180.25, notional: 4_513.5, quote: 'USDT', venueLabel: 'Binance DEMO', protection: [] }, startedAt: T0 } }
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

  it("Filled and Set show the order id and status from Binance's answer; a long id is shortened to fit, never the status", () => {
    const eth = spotEth({ writable: true, size: 0.1407, sizeText: '0.1407', markPrice: 1_719, stopPrice: 1_630, risk: { kind: 'stop', price: 1_630, distance: 0.052, quantity: 0.1407, amount: 12.5 }, chart: { key: 'candles-binance-ETHUSDT-1', candles: candles(1_719) } })
    const at = (result: ExecResult) => buildScreen({ ...withData([eth]), mode: { kind: 'done', result, startedAt: T0 } }, T0 + 2_000)
    const sold = (orderId: number, status: string): ExecResult => ({ kind: 'filled', side: 'SELL', quantity: '0.0703', symbol: 'ETH', avgPrice: 1_719.13, notional: 120.85, quote: 'USDT', venueLabel: 'Binance spot TESTNET', protection: [{ kind: 'stop', stopPrice: 1_630, quantity: '0.0704', ok: true, orderId: orderId + 1, status: 'NEW' }], orderId, status })
    const set = (orderId: number, status: string): ExecResult => ({ kind: 'set', what: 'stop', stopPrice: 1_640, quantity: '0.0396', symbol: 'ETH', venueLabel: 'Binance spot TESTNET', orderId, status })
    // The live ids from the README's Verified table: the same number as the allOrders row.
    expect(content(at(sold(11_917_670, 'FILLED')), 'title')).toBe('Filled · order 11917670 · FILLED')
    expect(content(at(set(11_918_092, 'NEW')), 'title')).toBe('Set · order 11918092 · NEW')
    // Without an id the page says what it always said.
    const { orderId: _id, status: _st, ...bare } = sold(1, 'FILLED') as Extract<ExecResult, { kind: 'filled' }>
    expect(content(at(bare), 'title')).toBe('Filled')
    // The longest id JavaScript keeps exact, with the longest statuses: shortened to fit, status whole.
    const max = Number.MAX_SAFE_INTEGER
    for (const spec of [at(sold(max, 'PARTIALLY_FILLED')), at(set(max, 'EXPIRED_IN_MATCH'))]) {
      const title = texts(spec).find((t) => t.name === 'title')!
      expect(title.content).toMatch(/ · (PARTIALLY_FILLED|EXPIRED_IN_MATCH)$/)
      expect(title.content).toContain(String(max).slice(-4))
      expect(fits(title.content, title.width)).toBe(true)
      expectValid(spec)
    }
  })

  it('the done page says "Yes · via R1 ring" only when the Yes came from the ring', () => {
    const result: ExecResult = { kind: 'set', what: 'stop', stopPrice: 1_640, quantity: '0.0396', symbol: 'ETH', venueLabel: 'Binance spot TESTNET', orderId: 11_918_092, status: 'NEW' }
    const hint = (via?: 'ring' | 'right' | 'left') => content(buildScreen({ ...withData([position()]), mode: { kind: 'done', result, startedAt: T0, ...(via ? { via } : {}) } }, T0 + 2_000), 'hint')
    expect(hint('ring')).toBe('Yes · via R1 ring · Tap: back')
    for (const via of ['right', 'left', undefined] as const) expect(hint(via)).toBe('Tap: back')
  })

  it('the listen page says the audio is not kept, once, while the microphone is open; nothing is cut', () => {
    const live = spotEth({ id: 'binance:ETHUSDT', venueLabel: 'Binance spot TESTNET', size: 0.1875, sizeText: '0.1875', markPrice: 1_715, stopPrice: 1_630, risk: { kind: 'stop', price: 1_630, distance: 0.05, quantity: 0.1875, amount: 16 } })
    const short = spotEth({ id: 'binance:ETHUSDT', venueLabel: 'Binance', sizeText: '2' })
    for (const p of [live, short, hlShort()]) {
      const spec = buildScreen({ ...withData([p]), mode: { kind: 'listen', startedAt: T0, positionId: p.id } }, T0 + 1_000)
      const all = texts(spec)
      expect(all.filter((t) => t.content.includes('audio not kept')).length).toBe(1)
      for (const t of all) expect(fits(t.content, t.width)).toBe(true)
      expect(all.filter((t) => t.content.endsWith('...'))).toEqual([])
    }
    // With a short destination the note sits on the destination line itself.
    const spec = buildScreen({ ...withData([short]), mode: { kind: 'listen', startedAt: T0, positionId: short.id } }, T0 + 1_000)
    expect(content(spec, 'title')).toBe('-> ETH LONG 2 · Binance · audio not kept')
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

describe('pacing and the chart', () => {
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

  it('the chart: the stop LIT and always in view, the entry DIM, a gauge to the stop; the key follows the levels', () => {
    const spot = spotEth({ id: 'binance:ETHUSDT', markPrice: 1_741, entryPrice: 1_744.45, stopPrice: 1_660, risk: { kind: 'stop', price: 1_660, distance: 0.0465, quantity: 0.5, amount: 40 }, chart: { key: 'candles-binance-ETHUSDT-1', candles: candles(1_741) } })
    const session = chartFor(spot, { kind: 'session' })!
    expect(session.key).toBe('candles-binance-ETHUSDT-1|s1660e1744.45')
    expect(session.chart.levels).toEqual([{ price: 1_744.45, value: DIM }, { price: 1_660, value: LIT, pin: true }])
    expect(session.chart.gauge).toEqual({ to: 1_660, value: MID })
    expect(chartFor({ ...spot, risk: { ...spot.risk, price: 1_680 } }, { kind: 'session' })!.key).not.toBe(session.key)
    expect(chartFor({ ...spot, chart: null }, { kind: 'session' })).toBeNull()
    // The card for a new stop: the old stop DIM, the new one LIT.
    const card = chartFor(spot, { kind: 'stop', plan: planView({ kind: 'stop', level: 1_690 }) })!
    expect(card.chart.levels).toEqual([{ price: 1_660, value: DIM }, { price: 1_690, value: LIT, pin: true }])
    // Filled: a LIT tick at the fill price, the stop that stays LIT.
    const filled = chartFor(spot, { kind: 'filled', result: { kind: 'filled', side: 'SELL', quantity: '0.25', symbol: 'ETH', avgPrice: 1_740.9, notional: 435, quote: 'USDT', venueLabel: 'Binance spot TESTNET', protection: [{ kind: 'stop', stopPrice: 1_660, quantity: '0.25', ok: true }] } })!
    expect(filled.chart.levels).toEqual([{ price: 1_660, value: LIT, pin: true }, { price: 1_740.9, value: LIT, style: 'tick' }])
  })

  it('the stop card and Filled carry the chart, with every text beside or below it', () => {
    const spot = spotEth({ id: 'binance:ETHUSDT', markPrice: 1_741, stopPrice: 1_660, risk: { kind: 'stop', price: 1_660, distance: 0.0465, quantity: 0.5955, amount: 48 }, chart: { key: 'candles-binance-ETHUSDT-1', candles: candles(1_741) } })
    const plan = planView({ positionId: 'binance:ETHUSDT', kind: 'stop', level: 1_690, venueLabel: 'Binance spot TESTNET', badge: 'TESTNET', question: 'Stop at 1,690 for 0.5955 ETH on TESTNET?', detail: 'Stop-market sell · reduce-only · 2.9% below', note: 'Replaces your stop at 1,660' })
    const card = buildScreen({ ...withData([spot]), mode: { kind: 'confirm', plan, choice: 'yes', shownAt: T0 } }, T0 + 1_000)
    expect(card.containers.find((c) => c.kind === 'image')).toMatchObject({ name: 'chart', imageKey: 'candles-binance-ETHUSDT-1|c1660n1690' })
    expect(content(card, 'q')).toBe('Stop at 1,690 for 0.5955 ETH on TESTNET?')
    expect(content(card, 'choice')).toMatch(/^> Yes\s+No$/)
    // The longest candidate does not fit: "reduce-only" goes first, nothing is cut.
    expect(content(card, 'note')).toBe('2.9% below · replaces your stop at 1,660')
    expect(content(card, 'dest')).toBe('-> Binance spot TESTNET · cap 10,000 USDT')
    expectValid(card)
    const result = { kind: 'filled' as const, side: 'SELL' as const, quantity: '0.29770000', symbol: 'ETH', avgPrice: 1_740.9, notional: 518.27, quote: 'USDT', venueLabel: 'Binance spot TESTNET', protection: [{ kind: 'stop' as const, stopPrice: 1_660, quantity: '0.2978', ok: true }] }
    const done = buildScreen({ ...withData([spot]), mode: { kind: 'done', result, startedAt: T0 } }, T0 + 2_000)
    expect(texts(done).map((t) => [t.name, t.content])).toEqual([
      ['title', 'Filled'],
      ['l1', 'Sold 0.2977 ETH'],
      ['l2', 'at 1,741 · ~518 USDT'],
      ['venue', 'Binance spot TESTNET'],
      ['l3', 'Stop 1,660 kept on 0.2978 ETH'],
      ['hint', 'Tap: back'],
    ])
    expect(done.containers.find((c) => c.kind === 'image')).toMatchObject({ name: 'chart', imageKey: 'candles-binance-ETHUSDT-1|f1740.9k1660' })
    expectValid(done)
    // pageChart gives the controller exactly the chart the page shows.
    expect(pageChart({ ...withData([spot]), mode: { kind: 'done', result, startedAt: T0 } }, T0 + 2_000)?.key).toBe('candles-binance-ETHUSDT-1|f1740.9k1660')
    expect(pageChart(withData([spot]), T0 + 1_000)?.key).toBe('candles-binance-ETHUSDT-1|s1660enull'.replace('null', '-'))
  })
})
