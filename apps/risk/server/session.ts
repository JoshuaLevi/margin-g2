// The trading session on spot. Spot has no liquidation and the testnet's gifted coins have no buy
// price, so the number that always means something is P&L since the session started: the value
// of the holding now, plus the cash from your sells, minus the cash into your buys and fees, minus
// the value when the session first saw the position. Your own fills (myTrades) carry the realized
// part, so close half does not make half the session's gain disappear.
import type { Store } from '@headsup/server/store'
import type { Fill } from './venues'

/** Where a position stood when this session first saw it. */
export interface Baseline {
  readonly mark: number
  readonly size: number
  readonly at: number
}

export interface SessionState {
  readonly startedAt: number
  readonly baseline: Readonly<Record<string, Baseline>>
}

export interface SessionPnl {
  readonly pnl: number
  /** Against what the session put to work: the value at the start plus what it bought. */
  readonly pct: number | null
}

/** Holdings may differ from what the fills explain by this share (rounding, dust) before the session starts again. */
const SIZE_TOLERANCE = 0.005

/**
 * P&L since `base`, or null when the holding moved without fills that explain it (a deposit, a
 * transfer, a testnet reset). The caller then starts a fresh baseline rather than call that profit.
 */
export function sessionPnl(base: Baseline, fills: readonly Fill[], size: number, mark: number): SessionPnl | null {
  let bought = 0
  let sold = 0
  let cost = 0
  let proceeds = 0
  let quoteFees = 0
  let baseFees = 0
  for (const f of fills) {
    if (!(f.time > base.at)) continue
    if (f.side === 'buy') {
      bought += f.qty
      cost += f.qty * f.price
    } else {
      sold += f.qty
      proceeds += f.qty * f.price
    }
    quoteFees += f.quoteFee
    baseFees += f.baseFee
  }
  const expected = base.size + bought - sold - baseFees
  if (Math.abs(expected - size) > Math.max(1e-8, SIZE_TOLERANCE * Math.max(size, base.size))) return null
  const pnl = size * mark + proceeds - cost - quoteFees - base.size * base.mark
  const capital = base.size * base.mark + cost
  return { pnl, pct: capital > 0 ? pnl / capital : null }
}

function isBaseline(value: unknown): value is Baseline {
  const v = value as Partial<Baseline> | null
  return !!v && typeof v === 'object' && [v.mark, v.size, v.at].every((n) => typeof n === 'number' && Number.isFinite(n))
}

export async function startSession(store: Store, deviceId: string, now: number): Promise<SessionState> {
  const state: SessionState = { startedAt: now, baseline: {} }
  await store.set(`session:${deviceId}`, state)
  return state
}

/** The stored session; baselines in an older shape are dropped and taken again on the next poll. */
export async function loadSession(store: Store, deviceId: string, now: number): Promise<SessionState> {
  const saved = await store.get<{ startedAt?: unknown; baseline?: Record<string, unknown> }>(`session:${deviceId}`)
  if (!saved || typeof saved.startedAt !== 'number') return startSession(store, deviceId, now)
  const baseline = Object.fromEntries(Object.entries(saved.baseline ?? {}).filter(([, v]) => isBaseline(v))) as Record<string, Baseline>
  return { startedAt: saved.startedAt, baseline }
}

export async function saveSession(store: Store, deviceId: string, state: SessionState): Promise<void> {
  await store.set(`session:${deviceId}`, state)
}
