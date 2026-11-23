// The sparkline tile: closes of the last 30 finished candles, a 3 px line (hairlines vanish on
// the waveguide), a dot on the newest close, and a dashed line where liquidation or the stop
// sits when it is near enough to matter. Redrawn only when a new candle closes (new key).
import { createRaster, dashedLine, fillCircle, polyline, type Raster } from '@headsup/core/glasses/raster'
import { DIM, LIT } from '@headsup/core/art/shapes'

const PAD = 6

export function drawSpark(width: number, height: number, closes: readonly number[], level: number | null): Raster {
  const r = createRaster(width, height)
  if (closes.length < 2) return r
  let lo = Math.min(...closes)
  let hi = Math.max(...closes)
  const span = Math.max(hi - lo, Math.abs(hi) * 0.0005)
  // Show the risk line only when it is within one chart height of the prices.
  const showLevel = level !== null && level > lo - span && level < hi + span
  if (showLevel) {
    lo = Math.min(lo, level)
    hi = Math.max(hi, level)
  }
  const range = Math.max(hi - lo, span)
  const x = (i: number) => PAD + (i / (closes.length - 1)) * (width - 2 * PAD)
  const y = (v: number) => PAD + (1 - (v - lo) / range) * (height - 2 * PAD)
  if (showLevel) dashedLine(r, PAD, width - PAD, Math.round(y(level)), 6, DIM)
  polyline(r, closes.map((v, i) => [x(i), y(v)] as const), 3, LIT)
  fillCircle(r, x(closes.length - 1), y(closes[closes.length - 1]!), 4, LIT)
  return r
}
