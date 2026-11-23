// The trading session on the lens as a pure state machine: data and gestures in, a new state
// and a list of effects out. The controller runs the effects (network, microphone, timers)
// and feeds the answers back. Tested without a bridge in test/machine.test.ts.
import type { Gesture, TapSource } from '@headsup/core/glasses/input'
import { nextAlerting } from '../../shared/risk'
import type { Corner, ExecResult, Intent, Interpretation, PlanView, PositionView, PositionsResponse } from '../../shared/types'

/** After this long without input the lens goes quiet (one corner value). */
export const IDLE_MS = 15_000
export const LISTEN_MS = 5_000
export const DONE_MS = 4_000
export const THINK_TIMEOUT_MS = 25_000
/** Data older than this is called stale on the lens. */
export const STALE_MS = 15_000
/**
 * A confirm card is armed this long after it appears. A tap meant for "thinking" (it looked stuck)
 * would otherwise land on Yes and send the order before the card was read.
 */
export const ARM_MS = 700

export const MENU = { speak: 1, closeHalf: 2, closeAll: 3, next: 4, corner: 5, refresh: 6 } as const

export type Mode =
  | { readonly kind: 'session' }
  | { readonly kind: 'listen'; readonly startedAt: number; readonly positionId: string }
  | { readonly kind: 'thinking'; readonly heard: string | null; readonly positionId: string; readonly startedAt: number }
  /** `shownAt`: taps in the first ARM_MS after a card appears do not count. */
  | { readonly kind: 'confirm'; readonly plan: PlanView; readonly choice: 'yes' | 'no'; readonly shownAt: number }
  /** `via`: where the Yes came from (the R1 ring or a temple), when the event said. */
  | { readonly kind: 'sending'; readonly plan: PlanView; readonly via?: TapSource }
  | { readonly kind: 'done'; readonly result: ExecResult; readonly startedAt: number; readonly via?: TapSource }
  | { readonly kind: 'notice'; readonly title: string; readonly message: string; readonly heard: string | null; readonly retry: boolean; readonly until: number }

export interface State {
  readonly mode: Mode
  readonly data: PositionsResponse | null
  /** When each venue last answered well. Positions of a failing venue are kept, marked stale. */
  readonly freshAt: Readonly<Record<string, number>>
  /** The server itself could not be reached. */
  readonly error: string | null
  readonly selectedId: string | null
  readonly lastInputAt: number
  readonly alerting: readonly string[]
  readonly demo: boolean
}

export type Effect =
  | { readonly type: 'listen'; readonly positionId: string }
  | { readonly type: 'stopListening' }
  | { readonly type: 'cancelListening' }
  | { readonly type: 'plan'; readonly positionId: string; readonly intent: Intent; readonly source: 'menu' | 'alert' }
  | { readonly type: 'execute'; readonly planId: string; readonly via?: TapSource }
  | { readonly type: 'cancelPlan'; readonly planId: string; readonly reason: 'no' | 'timeout' }
  | { readonly type: 'refresh' }
  | { readonly type: 'corner'; readonly corner: Corner }
  | { readonly type: 'celebrate' }
  | { readonly type: 'log'; readonly message: string }

export type Step = readonly [State, readonly Effect[]]

export function initialState(demo: boolean, now: number): State {
  return { mode: { kind: 'session' }, data: null, freshAt: {}, error: null, selectedId: null, lastInputAt: now, alerting: [], demo }
}

export const positionsOf = (s: State): readonly PositionView[] => s.data?.positions ?? []
export const selected = (s: State): PositionView | null => positionsOf(s).find((p) => p.id === s.selectedId) ?? positionsOf(s)[0] ?? null
export const isAlerting = (s: State, id: string | undefined): boolean => id !== undefined && s.alerting.includes(id)

export type Page = 'boot' | 'offline' | 'setup' | 'empty' | 'session' | 'alert' | 'quiet' | 'listen' | 'thinking' | 'confirm' | 'sending' | 'done' | 'notice'

/** Which page the lens shows. */
export function pageOf(s: State, now: number): Page {
  const m = s.mode
  if (m.kind !== 'session') return m.kind
  if (!s.data) return s.error ? 'offline' : 'boot'
  const p = selected(s)
  if (!p) return !s.demo && s.data.sources.length > 0 && s.data.sources.every((x) => !x.configured) ? 'setup' : 'empty'
  if (isAlerting(s, p.id)) return 'alert'
  return now - s.lastInputAt >= IDLE_MS ? 'quiet' : 'session'
}

/** New data: keep positions of a venue that failed this time, update alerts, surface a new alert. */
export function onData(s: State, response: PositionsResponse, now: number): Step {
  const failing = new Set(response.sources.filter((x) => !x.ok && x.configured).map((x) => x.venue))
  const kept = positionsOf(s).filter((p) => failing.has(p.venue) && !response.positions.some((n) => n.id === p.id))
  const positions = [...response.positions, ...kept]
  const freshAt = { ...s.freshAt }
  for (const src of response.sources) if (src.ok) freshAt[src.venue] = now
  const threshold = response.settings.thresholdPct
  const alerting = positions.filter((p) => nextAlerting(s.alerting.includes(p.id), p.risk.distance, threshold)).map((p) => p.id)
  const fresh = alerting.filter((id) => !s.alerting.includes(id))
  const effects: Effect[] = [...fresh.map((id) => ({ type: 'log' as const, message: `alert on ${id}` })), ...s.alerting.filter((id) => !alerting.includes(id)).map((id) => ({ type: 'log' as const, message: `alert off ${id}` }))]
  let selectedId = positions.some((p) => p.id === s.selectedId) ? s.selectedId : (positions[0]?.id ?? null)
  // A position that just crossed the threshold comes to the front, unless the wearer is busy.
  if (fresh.length > 0 && s.mode.kind === 'session') selectedId = fresh[0]!
  return [{ ...s, data: { ...response, positions }, freshAt, error: null, selectedId, alerting }, effects]
}

export function onDataError(s: State, message: string): State {
  return { ...s, error: message }
}

function notice(title: string, message: string, now: number, options: { heard?: string | null; retry?: boolean; ms?: number } = {}): Mode {
  return { kind: 'notice', title, message, heard: options.heard ?? null, retry: options.retry ?? false, until: now + (options.ms ?? 6_000) }
}

function move(s: State, by: number): State {
  const list = positionsOf(s)
  if (list.length < 2) return s
  const at = Math.max(0, list.findIndex((p) => p.id === selected(s)?.id))
  return { ...s, selectedId: list[(at + by + list.length) % list.length]!.id }
}

function act(s: State, intent: Intent, source: 'menu' | 'alert', now: number): Step {
  const p = selected(s)
  if (!p) return [{ ...s, mode: notice('Nothing to act on', 'There is no open position.', now) }, []]
  if (!p.writable) return [{ ...s, mode: notice('Read-only', `Margin never trades on ${p.venueLabel}. Act in its own app.`, now) }, []]
  return [{ ...s, mode: { kind: 'thinking', heard: null, positionId: p.id, startedAt: now } }, [{ type: 'plan', positionId: p.id, intent, source }]]
}

function listen(s: State, now: number): Step {
  const p = selected(s)
  if (!p) return [{ ...s, mode: notice('Nothing to act on', 'There is no open position.', now) }, []]
  return [{ ...s, mode: { kind: 'listen', startedAt: now, positionId: p.id } }, [{ type: 'listen', positionId: p.id }]]
}

function onMenu(s: State, itemId: number, now: number): Step {
  switch (itemId) {
    case MENU.speak:
      return listen(s, now)
    case MENU.closeHalf:
      return act(s, { kind: 'close', fraction: 0.5 }, 'menu', now)
    case MENU.closeAll:
      return act(s, { kind: 'close', fraction: 1 }, 'menu', now)
    case MENU.next:
      return [move(s, 1), []]
    case MENU.corner:
      return [s, [{ type: 'corner', corner: s.data?.settings.corner === 'risk' ? 'pnl' : 'risk' }]]
    case MENU.refresh:
      return [s, [{ type: 'refresh' }]]
    default:
      return [s, []]
  }
}

export function onGesture(prev: State, g: Gesture, now: number): Step {
  const page = pageOf(prev, now)
  const s: State = { ...prev, lastInputAt: now }
  const m = s.mode
  if (g.type === 'menu') {
    if (m.kind === 'session') return onMenu(s, g.itemId, now)
    if (m.kind === 'listen') {
      const [next, effects] = onMenu({ ...s, mode: { kind: 'session' } }, g.itemId, now)
      return [next, [{ type: 'cancelListening' }, ...effects]]
    }
    return [s, []]
  }
  switch (m.kind) {
    case 'session': {
      // Any input on the quiet page only wakes the lens.
      if (page === 'quiet') return [s, []]
      if (page === 'boot' || page === 'offline' || page === 'setup' || page === 'empty') return [s, g.type === 'tap' ? [{ type: 'refresh' }] : []]
      if (g.type === 'swipe') return [move(s, g.dir === 'down' ? 1 : -1), []]
      if (g.type !== 'tap') return [s, []]
      if (page === 'alert') return act(s, { kind: 'close', fraction: 0.5 }, 'alert', now)
      const p = selected(s)
      if (p && !p.writable) return [{ ...s, mode: notice('Read-only', `Margin never trades on ${p.venueLabel}. Act in its own app.`, now) }, []]
      return listen(s, now)
    }
    case 'listen':
      if (g.type === 'tap') return [s, [{ type: 'stopListening' }]]
      if (g.type === 'swipe') return [{ ...s, mode: { kind: 'session' } }, [{ type: 'cancelListening' }]]
      return [s, []]
    case 'thinking':
      return g.type === 'swipe' ? [{ ...s, mode: { kind: 'session' } }, []] : [s, []]
    case 'confirm':
      if (now - m.shownAt < ARM_MS) return [s, []]
      if (g.type === 'swipe') return [{ ...s, mode: { ...m, choice: m.choice === 'yes' ? 'no' : 'yes' } }, []]
      if (g.type !== 'tap') return [s, []]
      if (m.choice === 'yes') {
        const via = g.source ? { via: g.source } : {}
        return [{ ...s, mode: { kind: 'sending', plan: m.plan, ...via } }, [{ type: 'execute', planId: m.plan.id, ...via }]]
      }
      return [{ ...s, mode: notice('Cancelled', 'Nothing was sent.', now, { ms: 2_500 }) }, [{ type: 'cancelPlan', planId: m.plan.id, reason: 'no' }]]
    case 'sending':
      return [s, []]
    case 'done':
      return g.type === 'tap' ? [{ ...s, mode: { kind: 'session' } }, [{ type: 'refresh' }]] : [s, []]
    case 'notice':
      if (g.type === 'tap' && m.retry) return listen({ ...s, mode: { kind: 'session' } }, now)
      return g.type === 'tap' || g.type === 'swipe' ? [{ ...s, mode: { kind: 'session' } }, []] : [s, []]
  }
}

export function onTick(s: State, now: number): Step {
  const m = s.mode
  if (m.kind === 'listen' && now - m.startedAt >= LISTEN_MS) return [s, [{ type: 'stopListening' }]]
  if (m.kind === 'thinking' && now - m.startedAt >= THINK_TIMEOUT_MS) return [{ ...s, mode: notice('No answer', 'The server did not answer. Nothing was sent.', now, { retry: true }) }, []]
  if (m.kind === 'confirm' && now >= m.plan.expiresAt) {
    return [{ ...s, mode: notice('Not confirmed', 'No answer in 20 s. Nothing was sent.', now) }, [{ type: 'cancelPlan', planId: m.plan.id, reason: 'timeout' }]]
  }
  if (m.kind === 'done' && now - m.startedAt >= DONE_MS) return [{ ...s, mode: { kind: 'session' }, lastInputAt: now }, [{ type: 'refresh' }]]
  if (m.kind === 'notice' && now >= m.until) return [{ ...s, mode: { kind: 'session' }, lastInputAt: now }, []]
  return [s, []]
}

/** Listening ended; the words (if already known, as in DEMO) are being read. */
export function onHeard(s: State, heard: string | null, now: number): State {
  if (s.mode.kind !== 'listen') return s
  return { ...s, mode: { kind: 'thinking', heard, positionId: s.mode.positionId, startedAt: now } }
}

export function onInterpretation(s: State, result: Interpretation, now: number): State {
  if (s.mode.kind !== 'thinking') return s
  const heard = result.heard ?? s.mode.heard
  switch (result.kind) {
    case 'plan':
      return { ...s, mode: { kind: 'confirm', plan: result.plan, choice: 'yes', shownAt: now } }
    case 'ask':
      return { ...s, mode: notice('Say it again?', result.message, now, { heard, retry: true, ms: 10_000 }) }
    case 'refused':
      return { ...s, mode: notice('Not possible', result.message, now, { heard, ms: 8_000 }) }
    case 'cancelled':
      return { ...s, mode: notice('Cancelled', 'Nothing was sent.', now, { heard, ms: 2_500 }) }
  }
}

export function onVoiceError(s: State, message: string, now: number): State {
  if (s.mode.kind !== 'listen' && s.mode.kind !== 'thinking') return s
  return { ...s, mode: notice('Voice did not work', message, now, { retry: true, ms: 8_000 }) }
}

/** The order may have gone through: no answer came back, so the lens never claims "Not placed". */
export const MAYBE_SENT = 'The order may have gone through. Check the phone page before you try again.'

export type ExecOutcome =
  | { readonly ok: true; readonly result: ExecResult }
  /** `unknown`: no answer reached the lens or the server, so nobody knows whether Binance took the order. */
  | { readonly ok: false; readonly message: string; readonly unknown?: boolean }

export function onExecuted(s: State, outcome: ExecOutcome, now: number): Step {
  if (s.mode.kind !== 'sending') return [s, []]
  if (!outcome.ok) return [{ ...s, mode: notice(outcome.unknown ? 'No answer' : 'Not placed', outcome.message, now, { ms: 10_000 }) }, [{ type: 'refresh' }]]
  return [{ ...s, mode: { kind: 'done', result: outcome.result, startedAt: now, ...(s.mode.via ? { via: s.mode.via } : {}) } }, [{ type: 'celebrate' }, { type: 'refresh' }]]
}
