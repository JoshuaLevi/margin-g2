// Rough pixel widths of lens text, for tests and for trimming. The firmware font is
// proportional: digits advance about 12 px, █ and ━ exactly 20 px (the meter relies on it),
// a space exactly 5 px. Measured in simulator 0.9.5 (docs/even-platform notes); letters
// average about 12.3 px here, which runs 15-40 % over the drawn width, so a text that "fits"
// never wraps on the lens.
const SPACE = 5
const WIDE: Readonly<Record<string, number>> = { '█': 20, '━': 20, '▲': 18, '▼': 18, '▶': 18, '●': 18, '○': 18, '·': 8, ' ': SPACE, '.': 6, ',': 6, ':': 6, '|': 6, i: 6, l: 6, I: 6, j: 6, "'": 5, '"': 9 }

export function textWidth(text: string): number {
  let w = 0
  for (const ch of text) w += WIDE[ch] ?? (/[A-Z]/.test(ch) ? 14 : 12.3)
  return w
}

/** Usable width of a text box: padding on both sides and 10 px spare, or the text wraps. */
export function fits(text: string, boxWidth: number, padding = 6): boolean {
  return textWidth(text) <= boxWidth - 2 * padding - 10
}

/** Cuts text to fit a box, ending in "..." (the ellipsis glyph is not in the font). */
export function trimTo(text: string, boxWidth: number, padding = 6): string {
  if (fits(text, boxWidth, padding)) return text
  let out = text
  while (out.length > 1 && !fits(`${out}...`, boxWidth, padding)) out = out.slice(0, -1)
  return `${out.trimEnd()}...`
}

/**
 * Text boxes only align left, so a corner value is pushed against the right edge with
 * leading spaces. The box keeps its geometry, so a new value is a text upgrade.
 */
export function alignRight(text: string, boxWidth: number, padding = 6): string {
  const room = boxWidth - 2 * padding - 10 - textWidth(text)
  return room < SPACE ? text : `${' '.repeat(Math.floor(room / SPACE))}${text}`
}
