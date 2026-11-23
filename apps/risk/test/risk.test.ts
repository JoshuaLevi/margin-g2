import { describe, expect, it } from 'vitest'
import { formatAge, formatMoney, nicePrice, formatPct, formatPrice, formatQty, formatSignedMoney, shortAddress } from '../shared/format'
import { clampThreshold, distanceTo, meterCells, meterGlyphs, movePct, nextAlerting, pnlBetween } from '../shared/risk'

describe('risk math', () => {
  it('measures the distance to liquidation per side', () => {
    expect(distanceTo('long', 60_000, 58_500)).toBeCloseTo(0.025)
    expect(distanceTo('short', 1_700, 1_850)).toBeCloseTo(0.0882, 4)
    // Crossed lines are 0, missing lines are unknown.
    expect(distanceTo('long', 58_000, 58_500)).toBe(0)
    expect(distanceTo('short', 1_900, 1_850)).toBe(0)
    expect(distanceTo('long', 60_000, null)).toBeNull()
    expect(distanceTo('long', 60_000, 0)).toBeNull()
  })

  it('fills the 20-cell meter half a percent per cell, up to 10 %', () => {
    expect(meterCells(0.041)).toBe(8)
    expect(meterCells(0.02)).toBe(4)
    expect(meterCells(0.5)).toBe(20)
    expect(meterCells(0)).toBe(0)
    expect(meterCells(null)).toBe(0)
    const glyphs = meterGlyphs(0.041)
    expect([...glyphs]).toHaveLength(20)
    expect(glyphs).toBe('████████━━━━━━━━━━━━')
  })

  it('alerts at the threshold and clears only a quarter point above it', () => {
    expect(nextAlerting(false, 0.021, 2)).toBe(false)
    expect(nextAlerting(false, 0.02, 2)).toBe(true)
    expect(nextAlerting(true, 0.0222, 2)).toBe(true)
    expect(nextAlerting(true, 0.0226, 2)).toBe(false)
    expect(nextAlerting(true, null, 2)).toBe(false)
  })

  it('computes PnL and moves for both sides', () => {
    expect(pnlBetween('long', 0.5, 59_200, 60_000)).toBeCloseTo(400)
    expect(pnlBetween('short', 4, 1_700, 1_650)).toBeCloseTo(200)
    expect(movePct('long', 100, 103)).toBeCloseTo(0.03)
    expect(movePct('short', 100, 103)).toBeCloseTo(-0.03)
    expect(movePct('long', 0, 1)).toBeNull()
    expect(clampThreshold(0.1)).toBe(0.5)
    expect(clampThreshold(2.345)).toBe(2.35)
    expect(clampThreshold(99)).toBe(20)
  })
})

describe('formatting for a glance', () => {
  it('prices', () => {
    expect(formatPrice(60_301.27)).toBe('60,301')
    expect(formatPrice(60_301.27, true)).toBe('60,301.27')
    expect(formatPrice(1_681.92)).toBe('1,681.9')
    expect(formatPrice(1_681.92, true)).toBe('1,681.92')
    expect(formatPrice(150)).toBe('150')
    expect(formatPrice(2.4513)).toBe('2.451')
    expect(formatPrice(0.004312)).toBe('0.004312')
  })

  it('money, percent, quantities, age and addresses', () => {
    expect(formatSignedMoney(412.5)).toBe('+412.50')
    expect(formatSignedMoney(-16.311)).toBe('-16.31')
    expect(formatSignedMoney(-12_400.4)).toBe('-12,400')
    expect(formatMoney(7_700.4)).toBe('7,700')
    expect(formatMoney(5)).toBe('5.00')
    expect(formatPct(0.041)).toBe('4.1%')
    expect(formatPct(0.0085)).toBe('0.85%')
    expect(formatPct(0.031, true)).toBe('+3.1%')
    expect(formatPct(-0.597, true)).toBe('-59.7%')
    expect(formatQty('0.12500000')).toBe('0.125')
    expect(formatQty(4)).toBe('4')
    expect(formatQty(0.07265)).toBe('0.07265')
    expect(formatAge(400)).toBe('now')
    expect(formatAge(4_200)).toBe('now')
    expect(formatAge(17_900)).toBe('15 s ago')
    expect(formatAge(125_000)).toBe('2 min ago')
    expect(formatAge(4_000_000)).toBe('over 1 h ago')
    expect(nicePrice(59_127.4)).toBe(59_100)
    expect(nicePrice(1_649.3)).toBe(1_650)
    expect(nicePrice(2.4513)).toBe(2.45)
    expect(shortAddress('0x00000000000000000000000000000000000000aa')).toBe('0x0000...00aa')
  })
})
