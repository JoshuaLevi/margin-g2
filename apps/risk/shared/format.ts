// Number formatting for a glance: thousands separators, few decimals, signs where they mean
// something. Pure; used by the lens, the phone page and the confirm card words.

/** Groups the integer part with commas: 60301.5 -> "60,301.5". */
function group(fixed: string): string {
  const [int = '0', frac] = fixed.split('.')
  const sign = int.startsWith('-') ? '-' : ''
  const digits = sign ? int.slice(1) : int
  const grouped = digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  return frac === undefined ? `${sign}${grouped}` : `${sign}${grouped}.${frac}`
}

/** Prices at a glance: 60,301 / 1,681.92 / 2.4513 / 0.004312. `precise` keeps cents on big prices. */
export function formatPrice(price: number, precise = false): string {
  const abs = Math.abs(price)
  if (!Number.isFinite(price)) return '-'
  if (abs >= 10_000) return group(price.toFixed(precise ? 2 : 0))
  if (abs >= 100) return group(price.toFixed(precise ? 2 : 1).replace(/\.0$/, precise ? '.0' : ''))
  if (abs >= 1) return group(price.toFixed(precise ? 4 : 3).replace(/0+$/, '').replace(/\.$/, ''))
  if (abs === 0) return '0'
  return Number(price.toPrecision(4)).toString()
}

/**
 * A price at a glance, on the lens and in the actions log: whole from 1,000 up (1,741), so a
 * decimal point never sits next to a thousands comma (the lens font draws "." like ","). The
 * exchange keeps the exact price; this is only how it reads.
 */
export function formatGlancePrice(price: number): string {
  return formatPrice(Math.abs(price) >= 1_000 ? Math.round(price) : price)
}

/** A round price for spoken examples: 59,127 -> 59,100; 1,649.3 -> 1,650; 2.4513 -> 2.45. */
export function nicePrice(price: number): number {
  const abs = Math.abs(price)
  const step = abs >= 10_000 ? 100 : abs >= 1_000 ? 10 : abs >= 100 ? 1 : abs >= 1 ? 0.01 : 0.0001
  return Number((Math.round(price / step) * step).toFixed(4))
}

/** Money with a sign: +412.50 / -16.31 / +12,400. */
export function formatSignedMoney(value: number): string {
  if (!Number.isFinite(value)) return '-'
  const abs = Math.abs(value)
  const body = abs >= 10_000 ? group(abs.toFixed(0)) : group(abs.toFixed(2))
  return `${value < 0 ? '-' : '+'}${body}`
}

/**
 * P&L at a glance: whole units from 100 up (+1,235), cents below (+12.40). On the lens the decimal
 * point looks like a comma, so it only appears where there are no thousands.
 */
export function formatPnl(value: number): string {
  if (!Number.isFinite(value)) return '-'
  const abs = Math.abs(value)
  const body = abs >= 100 ? group(Math.round(abs).toFixed(0)) : group(abs.toFixed(2))
  return `${value < 0 ? '-' : '+'}${body}`
}

/** Money without a sign: 7,700 / 412.50. */
export function formatMoney(value: number): string {
  const abs = Math.abs(value)
  return abs >= 1000 ? group(value.toFixed(0)) : group(value.toFixed(2))
}

/** Amounts at a glance: whole units from 100 up (465, 7,700), cents below (12.40). */
export function formatAmount(value: number): string {
  return Math.abs(value) >= 100 ? group(Math.round(value).toFixed(0)) : group(value.toFixed(2))
}

/** A fraction as percent: 0.041 -> "4.1%", 0.0085 -> "0.85%". */
export function formatPct(fraction: number, signed = false): string {
  if (!Number.isFinite(fraction)) return '-'
  const pct = fraction * 100
  const abs = Math.abs(pct)
  const body = abs >= 100 ? abs.toFixed(0) : abs >= 1 ? abs.toFixed(1) : abs.toFixed(2)
  const sign = signed ? (pct < 0 ? '-' : '+') : pct < 0 ? '-' : ''
  return `${sign}${body}%`
}

/** Quantities as typed: 0.07265 -> "0.07265", 4 -> "4", 0.125000 -> "0.125". */
export function formatQty(qty: number | string): string {
  const n = typeof qty === 'string' ? Number(qty) : qty
  if (!Number.isFinite(n)) return '-'
  const fixed = n.toFixed(8).replace(/0+$/, '').replace(/\.$/, '')
  return group(fixed)
}

/**
 * Freshness in 5 s steps: "now", "5 s ago", "40 s ago", "2 min ago", "over 1 h ago". Steps keep
 * the lens still while polls arrive every 4 s, and it only counts up when an answer is late.
 */
export function formatAge(ms: number): string {
  if (ms < 5000) return 'now'
  const s = Math.floor(ms / 1000)
  if (s < 60) return `${Math.floor(s / 5) * 5} s ago`
  const m = Math.floor(s / 60)
  if (m < 60) return `${m} min ago`
  return 'over 1 h ago'
}

/** 0x1234567890abcdef... -> "0x1234...cdef". */
export function shortAddress(address: string): string {
  return address.length > 12 ? `${address.slice(0, 6)}...${address.slice(-4)}` : address
}
