// Exchange rounding and candles, the same on Binance spot and USD-M futures. Pure.
import { formatPrice } from '../../shared/format'
import type { CandleSeries } from '../../shared/types'

/** Decimals a step or tick allows: "0.00001000" -> 5, "1.00000000" -> 0. */
export function stepDecimals(step: string): number {
  const trimmed = step.includes('.') ? step.replace(/0+$/, '') : step
  const dot = trimmed.indexOf('.')
  return dot < 0 ? 0 : trimmed.length - dot - 1
}

/** Rounds a quantity down to the exchange step, as the string the API wants. */
export function floorToStep(qty: number, step: string): string {
  const s = Number(step)
  if (!(s > 0) || !(qty > 0)) return (0).toFixed(stepDecimals(step))
  const units = Math.floor(qty / s + 1e-9)
  return (units * s).toFixed(stepDecimals(step))
}

export function roundToTick(price: number, tick: string): string {
  const t = Number(tick)
  if (!(t > 0)) return String(price)
  return (Math.round(price / t) * t).toFixed(stepDecimals(tick))
}

/** After a failed order: which lifted stops and take profits are back, in plain words. */
export function putBackSentence(back: ReadonlyArray<{ kind: 'stop' | 'takeProfit'; stopPrice: number; ok: boolean }>): string {
  if (back.length === 0) return 'Nothing was changed.'
  const word = (k: 'stop' | 'takeProfit') => (k === 'stop' ? 'stop' : 'take profit')
  const lost = back.filter((b) => !b.ok)
  const list = (items: typeof back) => items.map((b) => `${word(b.kind)} at ${formatPrice(b.stopPrice)}`).join(' and ')
  if (lost.length === 0) return `Your ${list(back)} ${back.length > 1 ? 'are' : 'is'} back.`
  return `Your ${list(lost)} could not be set again: set ${lost.length > 1 ? 'them' : 'it'} again now.`
}

/** 20 closed candles of 5 minutes: 100 minutes of a session at a glance. */
export const CHART_CANDLES = 20
export const CHART_INTERVAL = '5m'
/** One extra, because the newest candle is still open and is left out. */
export const CHART_LIMIT = CHART_CANDLES + 1

/** Klines [openTime, open, high, low, close, volume, closeTime, ...] -> the closed candles; the key is the newest one's open time. */
export function candlesFromKlines(klines: readonly unknown[], now: number, prefix: string): CandleSeries | null {
  const rows = klines.filter((k): k is unknown[] => Array.isArray(k) && k.length >= 7 && Number(k[6]) < now)
  if (rows.length < 2) return null
  const candles = rows.slice(-CHART_CANDLES).map((k) => ({ open: Number(k[1]), high: Number(k[2]), low: Number(k[3]), close: Number(k[4]) }))
  if (candles.some((c) => ![c.open, c.high, c.low, c.close].every((v) => Number.isFinite(v) && v > 0))) return null
  return { key: `candles-${prefix}-${String(rows[rows.length - 1]![0])}`, candles }
}

interface Cached<T> {
  readonly at: number
  readonly value: T
}

/** A tiny per-key cache with a time to live, for exchange rules, trades and candles. */
export function ttlCache<T>(ttlMs: number, now: () => number) {
  const entries = new Map<string, Cached<T>>()
  return {
    async get(key: string, load: () => Promise<T>): Promise<T> {
      const hit = entries.get(key)
      if (hit && now() - hit.at < ttlMs) return hit.value
      const value = await load()
      entries.set(key, { at: now(), value })
      return value
    },
    drop(key: string): void {
      entries.delete(key)
    },
  }
}
