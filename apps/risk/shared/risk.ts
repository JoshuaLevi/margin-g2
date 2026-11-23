// Risk math for Margin. Pure and side-aware; tested in test/risk.test.ts.
import type { RiskLine, Side } from './types'

/** Cielo's liquidation alert fires at 2 %: the default, settable on the phone page. */
export const DEFAULT_THRESHOLD_PCT = 2
export const MIN_THRESHOLD_PCT = 0.5
export const MAX_THRESHOLD_PCT = 20
/** The meter is 20 glyphs of exactly 20 px: 400 px. */
export const METER_CELLS = 20
/** A full meter means the line is 10 % away or more; each cell is half a percent. */
export const METER_SPAN = 0.1
/** An alert clears only once the distance is this many percentage points past the threshold. */
export const HYSTERESIS_PCT = 0.25

/**
 * Fraction of the mark price left before `level` is hit. A long is hurt by a falling price,
 * so its line sits below; a short's line sits above. 0 when the line is already crossed.
 */
export function distanceTo(side: Side, mark: number, level: number | null): number | null {
  if (level === null || !Number.isFinite(level) || level <= 0 || !Number.isFinite(mark) || mark <= 0) return null
  const raw = side === 'long' ? (mark - level) / mark : (level - mark) / mark
  return Math.max(0, raw)
}

/** Filled cells for the distance that is left: 0.041 -> 8 of 20. */
export function meterCells(distance: number | null, span = METER_SPAN, cells = METER_CELLS): number {
  if (distance === null) return 0
  return Math.round(Math.min(1, Math.max(0, distance / span)) * cells)
}

/** The meter as █ (distance left) and ━ (distance used). */
export function meterGlyphs(distance: number | null, cells = METER_CELLS): string {
  const filled = meterCells(distance, METER_SPAN, cells)
  return '█'.repeat(filled) + '━'.repeat(cells - filled)
}

/** Alert with hysteresis: enters at the threshold, leaves a quarter point above it. */
export function nextAlerting(wasAlerting: boolean, distance: number | null, thresholdPct: number): boolean {
  if (distance === null) return false
  const pct = distance * 100
  return wasAlerting ? pct <= thresholdPct + HYSTERESIS_PCT : pct <= thresholdPct
}

/** Profit of `size` units moving from `from` to `to`, for this side. */
export function pnlBetween(side: Side, size: number, from: number, to: number): number {
  return (side === 'long' ? to - from : from - to) * size
}

/** Price move as a fraction, signed for the side (a falling price is a gain for a short). */
export function movePct(side: Side, from: number, to: number): number | null {
  if (!(from > 0)) return null
  const raw = (to - from) / from
  return side === 'long' ? raw : -raw
}

export function clampThreshold(pct: number): number {
  return Math.min(MAX_THRESHOLD_PCT, Math.max(MIN_THRESHOLD_PCT, Math.round(pct * 100) / 100))
}

/**
 * A risk line with what it covers: `quantity` units, and the quote money between the mark and the
 * line for those units (what a stop that fires now would cost; 0 once the line is crossed).
 */
export function riskLine(kind: 'liq' | 'stop', side: Side, mark: number, price: number | null, quantity: number): RiskLine {
  const distance = distanceTo(side, mark, price)
  if (price === null || distance === null) return { kind: 'none', price: null, distance: null, quantity: null, amount: null }
  return { kind, price, distance, quantity, amount: Math.max(0, side === 'long' ? mark - price : price - mark) * quantity }
}

export const NO_RISK_LINE: RiskLine = { kind: 'none', price: null, distance: null, quantity: null, amount: null }

