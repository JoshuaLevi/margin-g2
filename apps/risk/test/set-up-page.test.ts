// A device without the access code and without a key of its own: the lens sends the wearer to
// the phone page (a set-up step), it does not say the server is unreachable.
import { describe, expect, it } from 'vitest'
import { ACCESS_NEEDED } from '@headsup/server/access'
import { SET_UP_NEEDED } from '../shared/messages'
import { fits } from '../src/lens/fit'
import { buildScreen } from '../src/lens/screens'
import * as m from '../src/session/machine'
import { T0 } from './lens-helpers'

const linesOf = (error: string) => buildScreen(m.onDataError(m.initialState(false, T0), error), T0).containers.flatMap((c) => (c.kind === 'text' ? [c.content] : []))

describe('set-up page on the lens', () => {
  it('names both ways in, in full, on lines that fit the lens', () => {
    const lines = linesOf(SET_UP_NEEDED)
    expect(lines[0]).toBe('Margin · set up on your phone')
    expect(lines.slice(1, 3).join(' ')).toBe(SET_UP_NEEDED)
    expect(lines).toContain('testnet.binance.vision: free, virtual money')
    expect(lines.join(' ')).not.toMatch(/can't reach/i)
    for (const line of lines) expect(fits(line, 576), line).toBe(true)
  })

  it('keeps the access-code page for a server that only knows the code', () => {
    expect(linesOf(ACCESS_NEEDED)).toContain('Access code needed')
  })
})
