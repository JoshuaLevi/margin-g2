// Intent + position -> a reduce-only order plan in plain words, or a reason not to.
// Trust Wallet's rule: show what will happen, in plain words, before anything is signed.
// Pure: the server stores the plan and only executes it after a Yes on the lens.
//
// Protection rule: a plan never leaves what stays open less protected than the wearer asked for.
// On spot a stop locks the coins it would sell, so a partial close that needs those coins lifts
// the stop, sells, and sets the stop again on what is left (`restore`). A take profit never
// pushes out a stop. On futures a stop is closePosition and covers whatever is left by itself.
import { describeIntent } from '../shared/commands'
import { formatAmount, formatMoney, formatPct, formatPrice, formatQty } from '../shared/format'
import type { Intent, PlanView, VenueId } from '../shared/types'
import { floorToStep, roundToTick } from './binance/numbers'
import type { CancelledOrder, PlanAction, ProtectiveLeg, ProtectiveOrder, TradingInfo, VenuePosition } from './venues'

/** The card on the lens counts down from this; the server keeps the plan a little longer. */
export const CONFIRM_MS = 20_000
export const PLAN_TTL_MS = CONFIRM_MS + 10_000
const EPS = 1e-12

export interface StoredPlan {
  readonly id: string
  readonly deviceId: string
  readonly positionId: string
  readonly venue: VenueId
  readonly intent: Intent
  readonly action: PlanAction
  readonly notional: number
  readonly view: PlanView
  readonly createdAt: number
  readonly expiresAt: number
  readonly source: string
  readonly heard: string | null
}

export type PlanOutcome =
  | { readonly kind: 'plan'; readonly plan: StoredPlan }
  | { readonly kind: 'ask'; readonly message: string }
  | { readonly kind: 'refused'; readonly message: string }
  | { readonly kind: 'cancelled' }

export interface PlanInput {
  readonly intent: Intent
  readonly position: VenuePosition
  readonly capUsd: number
  readonly deviceId: string
  readonly id: string
  readonly now: number
  readonly source: string
  readonly heard: string | null
}

interface Draft {
  readonly quantity: string
  readonly stopPrice: string | null
  readonly reference: number
  readonly question: string
  readonly detail: string
  readonly note: string | null
  readonly cancel: readonly ProtectiveOrder[]
  readonly restore: readonly ProtectiveLeg[]
}

const kindWord = (o: { kind: ProtectiveOrder['kind'] }): string => (o.kind === 'stop' ? 'stop' : 'take profit')
const sum = (orders: readonly { quantity: number }[]): number => orders.reduce((n, o) => n + o.quantity, 0)
/** The stop that fires first: the highest of a long, the lowest of a short. */
const nearestFirst = (side: VenuePosition['side']) => (a: ProtectiveOrder, b: ProtectiveOrder) => (side === 'long' ? b.stopPrice - a.stopPrice : a.stopPrice - b.stopPrice)

function listNote(orders: readonly ProtectiveOrder[]): string {
  return orders.map((o) => `${kindWord(o)} at ${formatPrice(o.stopPrice)}`).join(' and ')
}

/** Units the exchange accepts for a protective order: on the step, over the minimum quantity and notional. */
function legFor(o: ProtectiveOrder, quantity: number, t: TradingInfo): ProtectiveLeg | null {
  const q = floorToStep(quantity, t.step)
  if (!(Number(q) >= t.minQty) || Number(q) <= 0 || Number(q) * o.stopPrice < t.minNotional) return null
  return { kind: o.kind, stopPrice: roundToTick(o.stopPrice, t.tick), quantity: q }
}

/**
 * Spot close: frees only the coins the sale needs (take profits first, a stop last), then sets
 * every lifted order again on what is left, stops first. Returns the cancels, the restores and
 * what the stops cover afterwards.
 */
function spotClose(p: VenuePosition, t: TradingInfo, qty: number): { cancel: ProtectiveOrder[]; restore: ProtectiveLeg[]; dropped: ProtectiveOrder[]; locked: boolean } {
  const left = Math.max(0, p.size - qty)
  // Coins held by other open orders (a limit sell placed elsewhere) cannot be freed by Margin.
  const locked = qty > t.free + sum(t.protective) + EPS
  if (left <= EPS) return { cancel: [...t.protective], restore: [], dropped: [], locked }
  if (qty <= t.free + EPS) return { cancel: [], restore: [], dropped: [], locked }
  let need = qty - t.free
  const order = [...t.protective.filter((o) => o.kind === 'takeProfit'), ...t.protective.filter((o) => o.kind === 'stop').sort(nearestFirst(p.side)).reverse()]
  const cancel: ProtectiveOrder[] = []
  for (const o of order) {
    if (need <= EPS) break
    cancel.push(o)
    need -= o.quantity
  }
  // Coins left over after the sale that no untouched order holds: room for the lifted orders.
  let spare = left - sum(t.protective.filter((o) => !cancel.includes(o)))
  const restore: ProtectiveLeg[] = []
  const dropped: ProtectiveOrder[] = []
  for (const o of [...cancel.filter((c) => c.kind === 'stop').sort(nearestFirst(p.side)), ...cancel.filter((c) => c.kind === 'takeProfit')]) {
    const leg = spare > EPS ? legFor(o, Math.min(o.quantity, spare), t) : null
    if (leg) {
      restore.push(leg)
      spare -= Number(leg.quantity)
    } else dropped.push(o)
  }
  return { cancel, restore, dropped, locked }
}

/** What the stops cover once the order is through, in plain words for the confirm card. */
function coverNote(p: VenuePosition, left: string, stopsAfter: ReadonlyArray<{ stopPrice: number; quantity: number }>, dropped: readonly ProtectiveOrder[]): string {
  const leftText = `${formatQty(left)} ${p.symbol} left`
  if (Number(left) <= 0) return 'Closes the whole position'
  const tpGone = dropped.find((o) => o.kind === 'takeProfit')
  if (stopsAfter.length === 0) {
    if (tpGone) return `TP ${formatPrice(tpGone.stopPrice)} ends · ${leftText} · no stop`
    return dropped.some((o) => o.kind === 'stop') ? `${leftText} · too small for a stop` : `${leftText} · no stop`
  }
  const nearest = [...stopsAfter].sort((a, b) => (p.side === 'long' ? b.stopPrice - a.stopPrice : a.stopPrice - b.stopPrice))[0]!
  const covered = Math.min(Number(left), sum(stopsAfter))
  const all = covered + EPS >= Number(left)
  const amount = formatQty(floorToStep(covered, p.trading?.step ?? '0.00000001'))
  // A take profit that loses its coins is said first: it is the one change the wearer did not ask for.
  if (tpGone) return `TP ${formatPrice(tpGone.stopPrice)} ends · stop ${formatPrice(nearest.stopPrice)} covers ${all ? 'the rest' : amount}`
  return `${leftText} · stop ${formatPrice(nearest.stopPrice)} ${all ? 'covers it' : `covers ${amount}`}`
}

type LevelDraft = Draft | { readonly kind: 'ask' | 'refused'; readonly message: string }

function closeDraft(p: VenuePosition, t: TradingInfo, fraction: number, where: string, verb: string): LevelDraft {
  const quantity = floorToStep(fraction >= 1 ? p.size : p.size * fraction, t.step)
  const qty = Number(quantity)
  const left = floorToStep(Math.max(0, p.size - qty), t.step)
  const question = `Close ${formatQty(quantity)} ${p.symbol} ${p.side} on ${where}?`
  const detail = `Market ${verb} · reduce-only · ~${formatAmount(qty * p.markPrice)} ${p.quote}`
  if (t.locksUnits) {
    const { cancel, restore, dropped, locked } = spotClose(p, t, qty)
    if (locked) return { kind: 'refused', message: `Some of your ${p.symbol} is held by another open order. Cancel it on Binance first.` }
    if (Number(left) <= 0) return { quantity, stopPrice: null, reference: p.markPrice, question, detail, note: cancel.length > 0 ? `Cancels your ${listNote(cancel)} first` : 'Closes the whole position', cancel, restore: [] }
    const untouched = t.protective.filter((o) => o.kind === 'stop' && !cancel.includes(o))
    const stopsAfter = [...untouched, ...restore.filter((l) => l.kind === 'stop').map((l) => ({ stopPrice: Number(l.stopPrice), quantity: Number(l.quantity) }))]
    return { quantity, stopPrice: null, reference: p.markPrice, question, detail, note: coverNote(p, left, stopsAfter, dropped), cancel, restore }
  }
  // Futures: nothing is locked. A full close takes its stop and take profit with it; a partial
  // close leaves the closePosition stop, which covers whatever is left.
  const cancel = fraction >= 1 ? [...t.protective] : []
  if (fraction >= 1) return { quantity, stopPrice: null, reference: p.markPrice, question, detail, note: cancel.length > 0 ? `Cancels your ${listNote(cancel)} first` : 'Closes the whole position', cancel, restore: [] }
  const stops = t.protective.filter((o) => o.kind === 'stop').map((o) => ({ stopPrice: o.stopPrice, quantity: Number(left) }))
  return { quantity, stopPrice: null, reference: p.markPrice, question, detail, note: coverNote(p, left, stops, []), cancel, restore: [] }
}

/**
 * A spoken stop or take profit further than this share of the price is asked again, never put on
 * a card: "stop at 166" with ETH near 1,740 is a misheard 1,660, and a card with Yes preselected
 * would replace the real stop with one that never fires.
 */
export const MAX_LEVEL_DISTANCE = 0.5

function levelDraft(p: VenuePosition, t: TradingInfo, intent: Extract<Intent, { kind: 'stop' | 'takeProfit' }>, where: string, verb: string): LevelDraft {
  const price = Number(roundToTick(intent.price, t.tick))
  if (!(Math.abs(price - p.markPrice) <= p.markPrice * MAX_LEVEL_DISTANCE)) {
    return { kind: 'ask', message: `Heard ${formatPrice(price)}, far from the price (${formatPrice(p.markPrice)}). Say it again?` }
  }
  const isStop = intent.kind === 'stop'
  // A long's stop sits below the price and its target above; a short is the mirror image.
  const below = (isStop && p.side === 'long') || (!isStop && p.side === 'short')
  const word = isStop ? 'stop' : 'take profit'
  if (below && !(price < p.markPrice)) return { kind: 'ask', message: `A ${word} for a ${p.side} goes below the price (${formatPrice(p.markPrice)}). Say it again?` }
  if (!below && !(price > p.markPrice)) return { kind: 'ask', message: `A ${word} for a ${p.side} goes above the price (${formatPrice(p.markPrice)}). Say it again?` }
  if (isStop && p.risk.kind === 'liq' && p.risk.price !== null && (p.side === 'long' ? price <= p.risk.price : price >= p.risk.price)) {
    return { kind: 'ask', message: `That stop is past your liquidation at ${formatPrice(p.risk.price)}. Say it again?` }
  }
  const stopPrice = roundToTick(intent.price, t.tick)
  const same = t.protective.filter((o) => o.kind === intent.kind)
  const others = t.protective.filter((o) => o.kind !== intent.kind)
  let quantity = floorToStep(p.size, t.step)
  let cancel: ProtectiveOrder[] = [...same]
  let note: string | null = same.length > 0 ? `Replaces your ${listNote(same)}` : null
  if (t.locksUnits) {
    // Spot: the new order needs unlocked coins. It may lift the orders it replaces; a stop may
    // also lift a take profit, but a take profit never lifts a stop.
    const available = t.free + sum(same)
    if (isStop) {
      if (available + EPS < Number(quantity)) {
        cancel = [...same, ...others]
        note = `Replaces your ${listNote(cancel)}`
        // Coins held by other open orders stay out of reach: cover what can be covered.
        const reachable = floorToStep(Math.min(p.size, t.free + sum(cancel)), t.step)
        if (Number(reachable) < Number(quantity)) {
          quantity = reachable
          note = `Covers ${formatQty(reachable)} of ${p.sizeText}: other orders hold the rest`
        }
      }
    } else {
      const usable = floorToStep(Math.min(available, p.size), t.step)
      if (!(Number(usable) >= t.minQty) || Number(usable) <= 0) return { kind: 'refused', message: `Your stop holds the ${p.symbol}. Margin will not lift a stop for a take profit.` }
      if (Number(usable) < Number(quantity)) {
        quantity = usable
        note = `Your stop keeps the other ${formatQty(floorToStep(p.size - Number(usable), t.step))} ${p.symbol}`
      }
    }
  }
  const label = isStop ? 'Stop' : 'Take profit'
  return {
    quantity,
    stopPrice,
    reference: price,
    question: `${label} at ${formatPrice(price)} for ${formatQty(quantity)} ${p.symbol} on ${where}?`,
    detail: `${isStop ? 'Stop-market' : 'Take-profit'} ${verb} · reduce-only · ${formatPct(Math.abs(price - p.markPrice) / p.markPrice)} ${below ? 'below' : 'above'}`,
    note,
    cancel,
    restore: [],
  }
}

/** A protective order the plan lifts, as strings, so a failed order can set it again exactly. */
function cancelled(o: ProtectiveOrder, t: TradingInfo): CancelledOrder {
  return { orderId: o.orderId, kind: o.kind, stopPrice: roundToTick(o.stopPrice, t.tick), quantity: floorToStep(o.quantity, t.step) }
}

export function planFor(input: PlanInput): PlanOutcome {
  const { intent, position: p, capUsd } = input
  if (intent.kind === 'cancel') return { kind: 'cancelled' }
  if (!p.writable || !p.trading) return { kind: 'refused', message: `${p.venueLabel} is read-only in Margin. Act in its own app.` }
  const t = p.trading
  const where = p.badge.startsWith('DEMO') ? 'DEMO' : 'TESTNET'
  const side = p.side === 'long' ? ('SELL' as const) : ('BUY' as const)
  const verb = side === 'SELL' ? 'sell' : 'buy'

  const draft = intent.kind === 'close' ? closeDraft(p, t, intent.fraction, where, verb) : levelDraft(p, t, intent, where, verb)
  if ('kind' in draft) return draft

  const qty = Number(draft.quantity)
  const notional = qty * draft.reference
  if (!(qty > 0) || qty < t.minQty) return { kind: 'refused', message: `Too small to ${describeIntent(intent)}: ${formatQty(draft.quantity)} ${p.symbol} is under the ${formatQty(t.minQty)} minimum` }
  // Futures reduce-only orders pass minNotional 0: Binance checks its own minimum and its
  // refusal reaches the lens in plain words.
  if (notional < t.minNotional) return { kind: 'refused', message: `Too small: ${formatMoney(notional)} ${p.quote} is under the ${formatMoney(t.minNotional)} ${p.quote} minimum` }
  if (notional > capUsd) return { kind: 'refused', message: `${formatMoney(notional)} ${p.quote} is over your cap of ${formatMoney(capUsd)}. Change the cap on the phone page.` }

  const kind = intent.kind
  const action: PlanAction = {
    kind: kind === 'close' ? 'market' : kind,
    pair: t.pair,
    symbol: p.symbol,
    quote: p.quote,
    side,
    quantity: draft.quantity,
    stopPrice: draft.stopPrice,
    cancel: draft.cancel.map((o) => cancelled(o, t)),
    restore: draft.restore,
    positionSide: t.positionSide,
    reduceOnly: true,
    clientOrderId: `margin-${input.id}`,
  }
  const expiresAt = input.now + PLAN_TTL_MS
  const view: PlanView = { id: input.id, positionId: p.id, kind, venueLabel: p.venueLabel, badge: p.badge, question: draft.question, detail: draft.detail, note: draft.note, capUsd, quote: p.quote, level: draft.stopPrice === null ? null : Number(draft.stopPrice), expiresAt: input.now + CONFIRM_MS }
  return {
    kind: 'plan',
    plan: { id: input.id, deviceId: input.deviceId, positionId: p.id, venue: p.venue, intent, action, notional, view, createdAt: input.now, expiresAt, source: input.source, heard: input.heard },
  }
}

/** Before executing: the position may have shrunk, the price moved, or its orders changed since the card was shown. */
export function recheck(plan: StoredPlan, position: VenuePosition | undefined, capUsd: number): string | null {
  if (!position) return 'That position is gone. Nothing was sent.'
  const qty = Number(plan.action.quantity)
  const tolerance = Number(position.trading?.step ?? 0) / 2
  if (qty > position.size + tolerance) return `The position is now ${position.sizeText} ${position.symbol}, smaller than this order. Nothing was sent.`
  const open = new Set((position.trading?.protective ?? []).map((o) => o.orderId))
  if (plan.action.cancel.some((o) => !open.has(o.orderId))) return 'Your stop or take profit changed since the card. Nothing was sent.'
  const reference = plan.action.kind === 'market' ? position.markPrice : Number(plan.action.stopPrice)
  if (qty * reference > capUsd) return `Over your cap of ${formatMoney(capUsd)} at the current price. Nothing was sent.`
  return null
}
