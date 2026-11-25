// Every lens page, as a pure function of the session state. Brightness carries the hierarchy:
// 4 for the one thing, 3 for detail, 2 for context, 1 for hints. The session and alert pages
// share one skeleton, so a poll or an alert only upgrades texts and never rebuilds.
import { CELEBRATION } from '@headsup/core/glasses/frames'
import { captureLayer, image, line } from '@headsup/core/screens/layout'
import type { Brightness, ContainerSpec, MenuItemSpec, ScreenSpec, TextSpec } from '@headsup/core/screens/spec'
import { APP_NAME } from '../../shared/brand'
import { SET_UP_NEEDED } from '../../shared/messages'
import { formatAge, formatAmount, formatGlancePrice, formatMoney, formatPct, formatPnl, formatPrice, formatQty, formatSignedMoney, nicePrice } from '../../shared/format'
import { meterGlyphs } from '../../shared/risk'
import type { ExecResult, PlanView, PositionView } from '../../shared/types'
import { BLANK_CHART, CHART, chartFor, type LensChart } from './chart'
import { MENU, pageOf, positionsOf, selected, STALE_MS, type Page, type State } from '../session/machine'
import { alignRight, fits, trimTo } from './fit'

export { BLANK_CHART, CHART } from './chart'
/** The left column beside the chart: hero, price and meter. */
export const HALF = 280
/** Meter cells that fit the left column with "STOP " and the percent: 6 of 20 px, 10 % in all. */
export const LENS_METER_CELLS = 6
/** The alert's one number gets a frame; a frame changes the layout, so the alert is a rebuild (no blinking). */
export const ALERT_BORDER = { width: 3, color: 15, radius: 6 } as const
export const FRAME = { x: 24, y: 72, size: 144 } as const
/** Next's quiet corner: top right, wide enough for a short label ("PnL +3,139", "LIQ 4.2%"). */
export const CORNER = { x: 400, width: 176 } as const
/** Distances past 50 % are noise on the lens ("6842%"); they read as far. */
export const FAR = 0.5
/** Frames of the "Filled" ring, one every 160 ms. */
export const FRAME_MS = 160

export const MENU_ITEMS: readonly MenuItemSpec[] = [
  { id: MENU.speak, label: 'Speak a command' },
  { id: MENU.closeHalf, label: 'Close half' },
  { id: MENU.closeAll, label: 'Close all' },
  { id: MENU.next, label: 'Next position' },
  { id: MENU.corner, label: 'Quiet: PnL or stop' },
  { id: MENU.refresh, label: 'Refresh now' },
]

/** Text that fits its box; an empty string becomes one space (the firmware refuses empty text). */
function text(id: number, name: string, y: number, content: string, brightness: Brightness, width = 576, x = 0, height = 40): TextSpec {
  const fitted = content.length === 0 ? ' ' : height > 40 ? content : trimTo(content, width)
  return { ...line(id, name, y, fitted, brightness, width, x), height }
}

function page(name: string, containers: readonly ContainerSpec[], menu: readonly MenuItemSpec[] = []): ScreenSpec {
  return { name, containers: [...containers, captureLayer(containers.length + 1)], menu }
}

const arrow = (v: number): string => (v < 0 ? '▼' : '▲')
const demoTag = (s: State): string => (s.demo ? ' · DEMO' : '')

function ageOf(s: State, p: PositionView, now: number): { text: string; stale: boolean } {
  const at = s.freshAt[p.venue]
  if (at === undefined) return { text: 'no data yet', stale: true }
  const age = now - at
  return { text: formatAge(age), stale: age > STALE_MS }
}

function headOf(s: State, p: PositionView, alert: boolean): string {
  const list = positionsOf(s)
  const index = list.findIndex((x) => x.id === p.id) + 1
  const lev = p.leverage ? `${p.leverage}x` : 'spot'
  const badge = s.demo && !p.badge.includes('DEMO') ? `DEMO ${p.badge}` : p.badge
  return `${alert ? 'ALERT · ' : ''}${p.symbol} ${p.side.toUpperCase()} ${p.sizeText} · ${lev} · ${badge}${list.length > 1 ? ` · ${index}/${list.length}` : ''}`
}

/** The first candidate that fits the box, so nothing ends in "...". */
function firstFit(candidates: readonly string[], width: number): string {
  return candidates.find((c) => fits(c, width)) ?? candidates[candidates.length - 1]!
}

/**
 * "Filled · order 11917670 · FILLED": the venue's own id and status, the same as the allOrders row,
 * so a write from the lens can be checked without trusting the app. When the box is too narrow
 * the id is shortened; the status never is.
 */
function orderTitle(word: string, r: ExecResult, width: number): string {
  if (r.orderId === undefined || !r.status) return word
  const id = String(r.orderId)
  return firstFit([`${word} · order ${id} · ${r.status}`, `${word} · #${id} · ${r.status}`, `${word} · #..${id.slice(-4)} · ${r.status}`, `${word} · ${r.status}`], width)
}


function pnlText(p: PositionView): string {
  if (p.pnl === null) return 'PnL not known yet'
  const money = `${arrow(p.pnl)} ${formatPnl(p.pnl)} ${p.quote}`
  if (p.pnlBasis === 'session') return firstFit([`${money} this session`, `${money} session`, money], HALF)
  return firstFit(p.pnlPct === null ? [money] : [`${money} ${formatPct(p.pnlPct, true)}`, money], HALF)
}

/** A price at a glance: whole from 1,000 up, so a decimal point never sits next to a thousands comma. */
const glance = formatGlancePrice

/** Spot: the cost basis from your own fills and P&L against it. Elsewhere: the mark price. */
function priceText(p: PositionView): string {
  const mark = `Mark ${glance(p.markPrice)}`
  if (p.marginMode !== 'spot') return mark
  if (p.entryPrice === null) return firstFit([`${mark} · entry unknown`, mark], HALF)
  const entry = `Entry ${glance(p.entryPrice)}`
  return firstFit(p.entryPnl === null ? [entry] : [`${entry} · ${arrow(p.entryPnl)} ${formatPnl(p.entryPnl)}`, entry], HALF)
}

const lineWord = (p: PositionView): string => (p.risk.kind === 'stop' ? 'STOP' : 'LIQ')
const distanceText = (distance: number): string => (distance >= FAR ? `>${FAR * 100}%` : formatPct(distance))

function meterText(p: PositionView): string {
  if (p.risk.kind === 'none' || p.risk.distance === null) {
    if (p.marginMode === 'spot') {
      const at = formatPrice(nicePrice(p.markPrice * 0.97))
      return firstFit([`No stop set · say "stop at ${at}"`, `No stop: "stop at ${at}"`, 'No stop set'], HALF)
    }
    return 'No liquidation price'
  }
  return `${lineWord(p)} ${meterGlyphs(p.risk.distance, LENS_METER_CELLS)} ${distanceText(p.risk.distance)}`
}

/** Spot: what the stop covers and what it costs from here if it fires; without a stop, the value. */
function spotDetail(p: PositionView, ageText: string): string {
  // With a known entry the price line shows it, so the mark goes here. Without one the price line
  // shows the mark, and this line says the entry is unknown (the column beside the chart is too narrow).
  const mark = p.entryPrice !== null ? `Mark ${glance(p.markPrice)}` : 'entry unknown'
  if (p.risk.kind !== 'stop' || p.risk.price === null) {
    const value = `Value ${formatAmount(p.size * p.markPrice)} ${p.quote}`
    return firstFit([[value, mark, ageText], [value, ageText]].map((parts) => parts.filter(Boolean).join(' · ')), 576)
  }
  const covered = p.risk.quantity ?? p.size
  const stop = covered + 1e-12 >= p.size ? `Stop ${formatPrice(p.risk.price)}` : `Stop ${formatPrice(p.risk.price)} on ${formatQty(covered)} of ${p.sizeText}`
  // Whole units from 10 up: cents next to thousands read badly on the lens.
  const cost = p.risk.amount === null || p.risk.amount === undefined ? null : `-${p.risk.amount >= 10 ? formatQty(Math.round(p.risk.amount)) : formatAmount(p.risk.amount)}`
  const candidates = [
    [stop, cost && `${cost} ${p.quote} if hit`, mark, ageText],
    [stop, cost && `${cost} ${p.quote} if hit`, ageText],
    [stop, cost && `${cost} if hit`, ageText],
    [stop, ageText],
  ]
  return firstFit(candidates.map((parts) => parts.filter(Boolean).join(' · ')), 576)
}

function detailText(s: State, p: PositionView, now: number): string {
  const age = ageOf(s, p, now)
  const source = s.data?.sources.find((x) => x.venue === p.venue)
  if (s.error) return `Server not answering · data ${age.text}`
  if (source && !source.ok) return `${source.message ?? `${source.label} failed`} · ${age.text}`
  if (p.marginMode === 'spot') return spotDetail(p, age.stale ? `STALE ${age.text}` : age.text)
  const level = p.risk.price !== null ? `${p.risk.kind === 'stop' ? 'Stop' : 'Liq'} ${formatPrice(p.risk.price)}` : null
  // On futures the stop is not the risk line (liquidation is), so it gets its own part.
  const stop = p.risk.kind !== 'stop' && p.stopPrice !== null ? `Stop ${formatPrice(p.stopPrice)}` : null
  const amount = p.marginUsed !== null ? formatAmount(p.marginUsed) : formatAmount(p.size * p.markPrice)
  const word = p.marginUsed !== null ? 'Margin' : 'Value'
  const ageText = age.stale ? `STALE ${age.text}` : age.text
  // Richest first; the first that fits wins, so nothing is cut off with "...".
  const candidates = [
    [level, stop, `${word} ${amount} ${p.quote}`, ageText],
    [level, stop, `${word} ${amount}`, ageText],
    [level, stop, ageText],
    [level, `${word} ${amount} ${p.quote}`, ageText],
  ].map((parts) => parts.filter(Boolean).join(' · '))
  return candidates.find((c) => fits(c, 576)) ?? candidates[candidates.length - 1]!
}

function hintText(s: State, p: PositionView, alert: boolean): string {
  const many = positionsOf(s).length > 1
  // The tap's action, never advice: no "suggested" next to a one-tap sell.
  if (alert) return p.writable ? 'Tap: close half · Hold: menu' : 'Read-only in Margin · Hold: menu'
  if (!p.writable) return `Read-only${many ? ' · Swipe: next' : ''} · Hold: menu`
  return `Tap: speak${many ? ' · Swipe: next' : ''} · Hold: menu`
}

/** Session and alert: same skeleton, so switching between them is a text upgrade. */
function sessionPage(s: State, p: PositionView, alert: boolean, now: number): ScreenSpec {
  const stale = s.error !== null || ageOf(s, p, now).stale
  const distance = p.risk.distance ?? 0
  const hero = alert ? `${lineWord(p)} ${formatPct(distance)} AWAY` : pnlText(p)
  // In an alert the distance takes the hero line and the P&L moves down to the second line.
  const price = alert ? pnlText(p) : priceText(p)
  const heroSpec = text(2, 'hero', 44, hero, stale ? 3 : 4, HALF)
  return page(
    alert ? 'alert' : 'session',
    [
      text(1, 'head', 0, headOf(s, p, alert), alert ? 3 : 2),
      // Framed: 44 px tall with 4 px padding, so the 27 px line still fits inside the 3 px frame
      // (at 40 px the text overflows and the firmware draws a scroll bar in the frame).
      alert ? { ...heroSpec, height: 44, padding: 4, border: ALERT_BORDER } : heroSpec,
      image(3, 'chart', CHART.x, CHART.y, CHART.width, CHART.height, chartFor(p, { kind: 'session' })?.key ?? BLANK_CHART),
      text(4, 'price', 88, price, alert ? 3 : 2, HALF),
      text(5, 'meter', 132, meterText(p), alert ? 2 : 3, HALF),
      text(6, 'detail', 176, detailText(s, p, now), stale ? 3 : 2),
      text(7, 'hint', 248, hintText(s, p, alert), alert ? 3 : 1),
    ],
    MENU_ITEMS,
  )
}

/** The quiet value with a short label, so it reads on its own: "PnL +3,139", "LIQ 4.2%", "STOP 1.1%". */
export function cornerValue(s: State, p: PositionView): string {
  if (s.data?.settings.corner === 'risk') return p.risk.distance === null ? '-' : `${lineWord(p)} ${distanceText(p.risk.distance)}`
  return p.pnl === null ? '-' : `PnL ${formatSignedMoney(Math.round(p.pnl)).replace(/\.00$/, '')}`
}

function quietPage(s: State, p: PositionView): ScreenSpec {
  const parts = [text(1, 'corner', 0, alignRight(trimTo(cornerValue(s, p), CORNER.width), CORNER.width), 2, CORNER.width, CORNER.x)]
  if (s.demo) parts.push(text(2, 'demo', 248, 'DEMO', 1, 120))
  return page('quiet', parts, MENU_ITEMS)
}

function rows(name: string, lines: ReadonlyArray<readonly [string, Brightness]>, hint: string, menu: readonly MenuItemSpec[] = []): ScreenSpec {
  const ys = [0, 44, 88, 132, 176]
  const names = ['title', 'l1', 'l2', 'l3', 'l4']
  const containers = lines.slice(0, 5).map(([content, b], i) => text(i + 1, names[i]!, ys[i]!, content, b))
  return page(name, [...containers, text(containers.length + 1, 'hint', 248, hint, 1)], menu)
}

function wrap2(message: string): [string, string] {
  const words = message.split(' ')
  let first = ''
  while (words.length > 0 && trimTo(`${first} ${words[0]}`.trim(), 576) === `${first} ${words[0]}`.trim()) first = `${first} ${words.shift()}`.trim()
  return [first, words.join(' ')]
}

function apiHost(): string {
  try {
    return new URL((import.meta.env.VITE_API_URL as string | undefined) ?? 'http://localhost:8792').host
  } catch {
    return 'the server'
  }
}

/** The server's own words when they add something to "Can't reach the Margin server". */
function offlineReason(error: string | null): string | null {
  if (!error || /reach the .*server/i.test(error)) return null
  return error
}

function statusPage(s: State, which: 'boot' | 'offline' | 'setup' | 'empty', now: number): ScreenSpec {
  const tag = demoTag(s)
  if (which === 'boot') return rows('boot', [[APP_NAME, 2], [`Connecting to the ${APP_NAME} server...`, 4], [apiHost(), 1]], `Tap: retry${tag}`, MENU_ITEMS)
  if (which === 'offline') {
    const reason = offlineReason(s.error)
    // No access code and no key of its own yet: a set-up step on the phone, not an outage.
    if (reason === SET_UP_NEEDED) {
      const [first, rest] = wrap2(reason)
      return rows('offline', [[`${APP_NAME} · set up on your phone`, 4], [first, 3], [rest, 3], ['testnet.binance.vision: free, virtual money', 2], [apiHost(), 1]], `Tap: check again · Hold: menu${tag}`, MENU_ITEMS)
    }
    // The server answered but refused this device: the access code goes on the phone page.
    const title = reason && /access.code/i.test(reason) ? 'Access code needed' : `Can't reach the ${APP_NAME} server`
    return rows('offline', [[title, 4], [apiHost(), 2], ...(reason ? [[reason, 2] as const] : []), ['Retrying every 5 s', 1]], `Tap: retry now · Hold: menu${tag}`, MENU_ITEMS)
  }
  const sources = s.data?.sources ?? []
  if (which === 'setup') {
    // A long step wraps onto a second row instead of ending in "..."; title, intro and two steps fill the five rows.
    const wrapped = sources.flatMap((x) => wrap2(x.message ?? x.label).filter((part) => part.length > 0))
    const steps = (wrapped.length <= 3 ? wrapped : sources.map((x) => x.message ?? x.label)).map((step) => [step, 2] as const)
    return rows('setup', [[`${APP_NAME} · set up on your phone`, 4], [`Open ${APP_NAME} on your phone to connect:`, 3], ...steps], 'Tap: check again · Hold: menu', MENU_ITEMS)
  }
  const fresh = Object.values(s.freshAt)
  const age = fresh.length > 0 ? `Updated ${formatAge(now - Math.max(...fresh))}` : ' '
  return rows('empty', [['No open positions', 3], ...sources.slice(0, 3).map((x) => [`${x.label}: ${x.ok ? (x.message ?? 'ok') : (x.message ?? 'failed')}`, 2] as const), [age, 1]], `Tap: refresh · Hold: menu${tag}`, MENU_ITEMS)
}

function destination(s: State, positionId: string): string {
  const p = positionsOf(s).find((x) => x.id === positionId)
  return p ? `-> ${p.symbol} ${p.side.toUpperCase()} ${p.sizeText} · ${p.venueLabel}` : '-> ?'
}

/** After a partial close: the stop that covers the rest, or loudly the one that could not be set again. */
export function protectionLine(r: ExecResult): { text: string; brightness: Brightness } | null {
  if (r.kind !== 'filled' || r.protection.length === 0) return null
  const word = (k: 'stop' | 'takeProfit') => (k === 'stop' ? 'Stop' : 'TP')
  const lost = r.protection.find((x) => !x.ok)
  if (lost) return { text: `${word(lost.kind)} ${formatPrice(lost.stopPrice)} NOT set again`, brightness: 4 }
  const kept = r.protection.find((x) => x.kind === 'stop') ?? r.protection[0]!
  return { text: `${word(kept.kind)} ${formatPrice(kept.stopPrice)} kept on ${formatQty(kept.quantity)} ${r.symbol}`, brightness: 3 }
}

/** The example phrases use the real price, so "stop at" is always a sensible number. */
export function examples(p: PositionView | null): string {
  if (!p) return '"stop at <price>" · "take profit at <price>"'
  // Spot with a stop on every coin: a take profit would be refused, so suggest what works.
  if (p.marginMode === 'spot' && p.risk.kind === 'stop' && (p.risk.quantity ?? 0) + 1e-12 >= p.size) return `"stop at ${formatPrice(nicePrice(p.markPrice * 0.99))}" · "close 25%"`
  const long = p.side === 'long'
  const stop = formatPrice(nicePrice(p.markPrice * (long ? 0.98 : 1.02)))
  const target = formatPrice(nicePrice(p.markPrice * (long ? 1.03 : 0.97)))
  return `"stop at ${stop}" · "take profit at ${target}"`
}

/** Said on the lens while the microphone is open, as on /privacy: the command's audio is not kept. */
export const AUDIO_NOTE = 'audio not kept'

/** The note goes after the destination when it fits there, else after the examples, else instead of them. */
function withAudioNote(head: string, hints: string): [string, string] {
  if (fits(`${head} · ${AUDIO_NOTE}`, 576)) return [`${head} · ${AUDIO_NOTE}`, hints]
  if (fits(`${hints} · ${AUDIO_NOTE}`, 576)) return [head, `${hints} · ${AUDIO_NOTE}`]
  return [head, `Your voice: ${AUDIO_NOTE}`]
}

/** What DEMO "hears": close half first (the stop moves to the rest), then a tighter stop. */
export function demoScript(p: PositionView | null, attempt: number): string {
  if (!p || attempt % 2 === 0) return 'close half'
  // 1 % away: still on the right side of the price after a few seconds of sway.
  const price = nicePrice(p.markPrice * (p.side === 'long' ? 0.99 : 1.01))
  return `stop at ${formatPrice(price)}`
}

const lowerFirst = (t: string): string => t.charAt(0).toLowerCase() + t.slice(1)

/** The card for a new stop: the question left of the chart (old stop DIM, new stop LIT), Yes / No under it. */
function stopCardPage(s: State, kind: 'confirm' | 'sending', plan: PlanView, choice: string, secs: number): ScreenSpec | null {
  const p = positionsOf(s).find((x) => x.id === plan.positionId)
  const chart = p && plan.kind === 'stop' ? chartFor(p, { kind: 'stop', plan }) : null
  if (!p || !chart || plan.level === null) return null
  const pct = `${formatPct(Math.abs(plan.level - p.markPrice) / p.markPrice)} ${plan.level < p.markPrice ? 'below' : 'above'}`
  const note = plan.note ? lowerFirst(plan.note) : null
  const line = firstFit([note ? `${pct} · reduce-only · ${note}` : `Stop-market sell · reduce-only · ${pct}`, note ? `${pct} · ${note}` : `reduce-only · ${pct}`, plan.note ?? pct], 576)
  return page(kind === 'sending' ? 'confirm-sending' : 'confirm', [
    text(1, 'dest', 0, `-> ${plan.venueLabel} · cap ${formatMoney(plan.capUsd)} ${plan.quote}`, 2),
    text(2, 'q', 44, plan.question, 4, HALF, 0, 80),
    image(3, 'chart', CHART.x, CHART.y, CHART.width, CHART.height, chart.key),
    text(4, 'choice', 132, choice, 4, HALF),
    text(5, 'note', 176, line, 2),
    text(6, 'hint', 248, kind === 'sending' ? ' ' : `Swipe: choose · Tap: confirm · ${secs} s`, 1),
  ])
}

/** Filled with the chart: the fill price as a LIT tick, the stop that stays LIT. */
function filledPage(s: State, r: Extract<ExecResult, { kind: 'filled' }>, hint: string): ScreenSpec | null {
  const p = positionsOf(s).find((x) => x.symbol === r.symbol && x.writable) ?? null
  const chart = p ? chartFor(p, { kind: 'filled', result: r }) : null
  if (!chart) return null
  const kept = protectionLine(r)
  return page('done', [
    text(1, 'title', 0, orderTitle('Filled', r, 576), 4),
    text(2, 'l1', 44, `${r.side === 'SELL' ? 'Sold' : 'Bought'} ${formatQty(r.quantity)} ${r.symbol}`, 3, HALF),
    text(3, 'l2', 88, firstFit([`at ${glance(r.avgPrice)} · ~${formatAmount(r.notional)} ${r.quote}`, `at ${glance(r.avgPrice)}`], HALF), 3, HALF),
    text(4, 'venue', 132, r.venueLabel, 2, HALF),
    image(5, 'chart', CHART.x, CHART.y, CHART.width, CHART.height, chart.key),
    ...(kept ? [text(6, 'l3', 176, kept.text, kept.brightness)] : []),
    text(kept ? 7 : 6, 'hint', 248, hint, 1),
  ])
}

/** The chart the current page shows, so the controller can register its image before rendering. */
export function pageChart(s: State, now: number): LensChart | null {
  const m = s.mode
  const which = pageOf(s, now)
  if (which === 'session' || which === 'alert') {
    const p = selected(s)
    return p ? chartFor(p, { kind: 'session' }) : null
  }
  if ((m.kind === 'confirm' || m.kind === 'sending') && m.plan.kind === 'stop') {
    const p = positionsOf(s).find((x) => x.id === m.plan.positionId)
    return p ? chartFor(p, { kind: 'stop', plan: m.plan }) : null
  }
  if (m.kind === 'done' && m.result.kind === 'filled') {
    const r = m.result
    const p = positionsOf(s).find((x) => x.symbol === r.symbol && x.writable)
    return p ? chartFor(p, { kind: 'filled', result: r }) : null
  }
  return null
}

export function buildScreen(s: State, now: number, voiceAttempt = 0): ScreenSpec {
  const which: Page = pageOf(s, now)
  const m = s.mode
  const tag = demoTag(s)
  switch (which) {
    case 'boot':
    case 'offline':
    case 'setup':
    case 'empty':
      return statusPage(s, which, now)
    case 'session':
    case 'alert':
      return sessionPage(s, selected(s)!, which === 'alert', now)
    case 'quiet':
      return quietPage(s, selected(s)!)
    case 'listen':
    case 'thinking': {
      const positionId = m.kind === 'listen' || m.kind === 'thinking' ? m.positionId : ''
      const p = positionsOf(s).find((x) => x.id === positionId) ?? null
      if (m.kind === 'listen') {
        const left = Math.max(1, Math.ceil((m.startedAt + 5_000 - now) / 1000))
        const say = s.demo ? `DEMO plays: "${demoScript(p, voiceAttempt)}"` : 'Say "close half" or "close all"'
        const [head, hints] = withAudioNote(destination(s, positionId), examples(p))
        return rows('listen', [[head, 2], [`Listening... ${left} s`, 4], [say, 2], [hints, 2]], `Tap: done · Swipe: cancel${tag}`, MENU_ITEMS)
      }
      const heard = m.kind === 'thinking' && m.heard ? `Heard: "${m.heard}"` : 'Working it out...'
      return rows('thinking', [[destination(s, positionId), 2], [heard, 4], [`Checking ${p?.symbol ?? 'the position'} on ${p?.venueLabel ?? 'the venue'}`, 2], [' ', 2]], `Swipe: cancel${tag}`, MENU_ITEMS)
    }
    case 'confirm':
    case 'sending': {
      const plan = m.kind === 'confirm' || m.kind === 'sending' ? m.plan : null
      if (!plan) return statusPage(s, 'empty', now)
      const secs = Math.max(0, Math.ceil((plan.expiresAt - now) / 1000))
      const choice = m.kind === 'sending' ? `Sending to ${plan.venueLabel}...` : m.kind === 'confirm' && m.choice === 'yes' ? '> Yes          No' : '   Yes        > No'
      const stopCard = stopCardPage(s, m.kind === 'sending' ? 'sending' : 'confirm', plan, choice, secs)
      if (stopCard) return stopCard
      return page(m.kind === 'sending' ? 'confirm-sending' : 'confirm', [
        text(1, 'dest', 0, `-> ${plan.venueLabel} · cap ${formatMoney(plan.capUsd)} ${plan.quote}`, 2),
        text(2, 'q', 40, plan.question, 4, 576, 0, 80),
        text(3, 'detail', 124, plan.detail, 3),
        text(4, 'note', 164, plan.note ?? ' ', 2),
        text(5, 'choice', 204, choice, 4),
        text(6, 'hint', 248, m.kind === 'sending' ? ' ' : `Swipe: choose · Tap: confirm · ${secs} s`, 1),
      ])
    }
    case 'done': {
      if (m.kind !== 'done') return statusPage(s, 'empty', now)
      const r = m.result
      // Said only for the ring: a temple tap is the default, and the event may not say at all.
      const back = `${m.via === 'ring' ? 'Yes · via R1 ring · ' : ''}Tap: back${tag}`
      const filled = r.kind === 'filled' ? filledPage(s, r, back) : null
      if (filled) return filled
      const frame = CELEBRATION[Math.min(CELEBRATION.length - 1, Math.floor((now - m.startedAt) / FRAME_MS))]!
      const title = r.kind === 'filled' ? 'Filled' : 'Set'
      const l1 = r.kind === 'filled' ? `${r.side === 'SELL' ? 'Sold' : 'Bought'} ${formatQty(r.quantity)} ${r.symbol} at ${glance(r.avgPrice)}` : `${r.what === 'stop' ? 'Stop' : 'Take profit'} at ${glance(r.stopPrice)}, ${formatQty(r.quantity)} ${r.symbol}`
      const kept = protectionLine(r)
      const x = FRAME.x + FRAME.size + 16
      const w = 576 - x
      // The live label "Binance spot TESTNET" is long for this column: drop detail before anything is cut.
      const l2 = firstFit(r.kind === 'filled' ? [`${r.venueLabel} · ~${formatAmount(r.notional)} ${r.quote}`, `${r.venueLabel} · ~${formatAmount(r.notional)}`, r.venueLabel] : [`${r.venueLabel} · reduce-only`, r.venueLabel], w)
      return page('done', [
        image(1, 'frame', FRAME.x, FRAME.y, FRAME.size, FRAME.size, frame),
        text(2, 'title', FRAME.y, orderTitle(title, r, w), 4, w, x),
        text(3, 'l1', FRAME.y + 44, l1, 3, w, x),
        text(4, 'l2', FRAME.y + 88, l2, 2, w, x),
        ...(kept ? [text(5, 'l3', FRAME.y + 132, kept.text, kept.brightness, w, x)] : []),
        text(kept ? 6 : 5, 'hint', 248, back, 1),
      ])
    }
    case 'notice': {
      if (m.kind !== 'notice') return statusPage(s, 'empty', now)
      const [a, b] = wrap2(m.message)
      return rows('notice', [[m.title, 4], [a, 3], [b, 3], [m.heard ? `Heard: "${m.heard}"` : ' ', 2]], `${m.retry ? 'Tap: try again · Swipe: back' : 'Tap: back'}${tag}`)
    }
  }
}
