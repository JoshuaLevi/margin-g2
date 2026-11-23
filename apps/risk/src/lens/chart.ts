// The candle chart on the lens, drawn by the shared renderer (@headsup/core/art/candles): 20
// candles, with the stop always in view as a LIT line and a gauge from the price to it. One chart
// per decision moment, never a dashboard: the session and the alert, the card for a new stop (the
// old stop DIM, the new one LIT), and Filled (a LIT tick at the fill price, the stop that stays).
// The key changes only with a new candle or a new level, so the image is sent again only then.
import { drawCandles, type CandleChart, type ChartLevel } from '@headsup/core/art/candles'
import { DIM, LIT, MID } from '@headsup/core/art/shapes'
import type { Raster } from '@headsup/core/glasses/raster'
import type { ExecResult, PlanView, PositionView } from '../../shared/types'

/** Right half of the lens, under the head line. No text may sit under it: an image paints over text. */
export const CHART = { x: 288, y: 44, width: 288, height: 128 } as const
export const BLANK_CHART = 'chart-none'

export type ChartView =
  | { readonly kind: 'session' }
  | { readonly kind: 'stop'; readonly plan: PlanView }
  | { readonly kind: 'filled'; readonly result: Extract<ExecResult, { kind: 'filled' }> }

export interface LensChart {
  readonly key: string
  readonly chart: CandleChart
}

const price = (v: number | null): string => (v === null ? '-' : String(v))

export function chartFor(p: PositionView, view: ChartView): LensChart | null {
  if (!p.chart) return null
  const levels: ChartLevel[] = []
  let gauge: CandleChart['gauge'] = null
  let tag: string
  if (view.kind === 'session') {
    // The risk line: your stop on spot, liquidation with leverage. The entry only when it is known.
    if (p.entryPrice !== null) levels.push({ price: p.entryPrice, value: DIM })
    if (p.risk.price !== null) {
      levels.push({ price: p.risk.price, value: LIT, pin: true })
      gauge = { to: p.risk.price, value: MID }
    }
    tag = `s${price(p.risk.price)}e${price(p.entryPrice)}`
  } else if (view.kind === 'stop') {
    if (view.plan.level === null) return null
    if (p.stopPrice !== null && p.stopPrice !== view.plan.level) levels.push({ price: p.stopPrice, value: DIM })
    levels.push({ price: view.plan.level, value: LIT, pin: true })
    gauge = { to: view.plan.level, value: MID }
    tag = `c${price(p.stopPrice)}n${view.plan.level}`
  } else {
    const r = view.result
    const kept = r.protection.find((x) => x.kind === 'stop' && x.ok)?.stopPrice ?? p.stopPrice
    if (kept !== null) levels.push({ price: kept, value: LIT, pin: true })
    levels.push({ price: r.avgPrice, value: LIT, style: 'tick' })
    tag = `f${r.avgPrice}k${price(kept)}`
  }
  return { key: `${p.chart.key}|${tag}`, chart: { candles: p.chart.candles, levels, gauge } }
}

export function drawChart(chart: CandleChart): Raster {
  return drawCandles(CHART.width, CHART.height, chart)
}
