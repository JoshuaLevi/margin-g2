// The Even Hub listing kit: the rules scripts/check-listing.mjs applies, on made-up input, and the
// kit in docs/ itself (texts, screenshots, icon) without the network.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { deflateSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { decodePng, iconProblems, LIMITS, limitProblems, onBase, parseListing, pngInfo, SHOT_COUNT, shotProblems, textProblems } from '../scripts/listing-lib'

const APP = resolve(import.meta.dirname, '..')

/** A minimal RGBA PNG (filter 0 on every row), so the tests need no image library. */
function png(width: number, height: number, pixel: (x: number, y: number) => readonly [number, number, number, number]): Buffer {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    return c >>> 0
  })
  const crc = (buf: Buffer) => {
    let c = 0xffffffff
    for (const byte of buf) c = crcTable[(c ^ byte) & 0xff]! ^ (c >>> 8)
    return (c ^ 0xffffffff) >>> 0
  }
  const chunk = (type: string, data: Buffer) => {
    const head = Buffer.alloc(8)
    head.writeUInt32BE(data.length, 0)
    head.write(type, 4, 'latin1')
    const tail = Buffer.alloc(4)
    tail.writeUInt32BE(crc(Buffer.concat([head.subarray(4), data])), 0)
    return Buffer.concat([head, data, tail])
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr.set([8, 6, 0, 0, 0], 8)
  const raw = Buffer.alloc(height * (width * 4 + 1))
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) raw.set(pixel(x, y), y * (width * 4 + 1) + 1 + x * 4)
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))])
}

const ON = [0xf4, 0xf4, 0xf4, 255] as const
const OFF = [0, 0, 0, 0] as const
/** A square of 2x2 blocks in the middle. */
const goodIcon = () => png(24, 24, (x, y) => (x >= 8 && x < 16 && y >= 8 && y < 16 ? ON : OFF))

describe('listing rules', () => {
  it('reads a PNG size and its pixels', () => {
    const image = png(5, 3, (x, y) => [x * 10, y * 20, 7, 255])
    expect(pngInfo(image)).toMatchObject({ width: 5, height: 3, bitDepth: 8, colorType: 6 })
    const decoded = decodePng(image)
    expect(Array.from(decoded.rgba.subarray((2 * 5 + 4) * 4, (2 * 5 + 4) * 4 + 4))).toEqual([40, 40, 7, 255])
    expect(pngInfo(Buffer.from('not a png at all, just some text bytes'))).toBeNull()
  })

  it('accepts an icon of opaque #F4F4F4 2x2 blocks on transparent, and a lens shot whose black is transparent', () => {
    expect(iconProblems(goodIcon())).toEqual([])
    expect(shotProblems(png(576, 288, (x, y) => (y === 10 && x < 100 ? [0, 255, 0, 230] : OFF)))).toEqual([])
  })

  it('refuses an icon with another colour, half transparency, a stray pixel, the wrong size or nothing on it, and a lens shot flattened onto black or of the wrong size', () => {
    expect(iconProblems(png(24, 24, (x, y) => (x < 2 && y < 2 ? [255, 255, 255, 255] : OFF))).join()).toMatch(/must be transparent or opaque #F4F4F4/)
    expect(iconProblems(png(24, 24, (x, y) => (x < 2 && y < 2 ? [0xf4, 0xf4, 0xf4, 128] : OFF))).join()).toMatch(/rgba\(244,244,244,128\)/)
    expect(iconProblems(png(24, 24, (x, y) => (x === 3 && y === 3 ? ON : OFF))).join()).toMatch(/not one 2x2 block/)
    expect(iconProblems(png(32, 32, () => ON))).toEqual(['icon is 32x32, must be 24x24'])
    expect(iconProblems(png(24, 24, () => OFF))).toEqual(['icon has no visible pixel'])
    expect(shotProblems(png(576, 288, (x, y) => (y === 10 && x < 100 ? [0, 255, 0, 255] : [0, 0, 0, 255]))).join()).toMatch(/no transparent pixel/)
    expect(shotProblems(png(576, 288, (x) => (x < 4 ? [0, 0, 0, 255] : OFF))).join()).toMatch(/1152 opaque black pixels/)
    expect(shotProblems(png(288, 144, () => OFF))).toEqual(['shot is 288x144, must be 576x288'])
  })

  it('holds name, tagline and description to 20, 50 and 1024 characters, a permission text to 300 and the release notes to 500, without a year or "Even" in the name', () => {
    expect(textProblems({ name: 'Margin', tagline: 'A trading session on the lens, testnet', description: 'x'.repeat(1024) })).toEqual([])
    expect(textProblems({ name: 'M'.repeat(21), tagline: 't'.repeat(51), description: 'd'.repeat(1025) })).toEqual([
      'name is 21 characters, at most 20',
      'tagline is 51 characters, at most 50',
      'description is 1025 characters, at most 1024',
    ])
    expect(textProblems({ name: 'Even Margin', tagline: 'Since 2026', description: 'ok' })).toEqual(['tagline contains a year', 'the name may not contain "Even"'])
    expect(limitProblems('the network text', 'x'.repeat(300), LIMITS.permission)).toEqual([])
    expect(limitProblems('the network text', 'x'.repeat(301), LIMITS.permission)).toEqual(['the network text is 301 characters, at most 300'])
    expect(limitProblems('release notes', 'r'.repeat(501), LIMITS.changelog)).toEqual(['release notes is 501 characters, at most 500'])
    expect(limitProblems('release notes', 'New in 2026', LIMITS.changelog)).toEqual(['release notes contains a year'])
    expect(limitProblems('release notes', '  ', LIMITS.changelog)).toEqual(['release notes is empty'])
  })

  it('reads the screenshots, the cover, the slots still to capture, the icon and both URLs from the listing file', () => {
    const md = ['# Kit', '## Screenshots', '| 1 | cover | ![a](screens/a.png) |', '| 2 | | ![b](screens/b.png) | to capture: the card |', '## Icon', '![icon](hub/icon.png)', '## Links', '- Privacy: https://x.example.org/privacy', '- Support: `https://x.example.org/support`', '## Other', '![c](screens/c.png)'].join('\n')
    expect(parseListing(md)).toEqual({ shots: ['screens/a.png', 'screens/b.png'], cover: 'screens/a.png', pending: ['screens/b.png'], icon: 'hub/icon.png', privacyUrl: 'https://x.example.org/privacy', supportUrl: 'https://x.example.org/support' })
  })

  it('moves a URL to another server with the same path, for a check before a deploy', () => {
    expect(onBase('https://headsup-margin.vercel.app/support', 'http://localhost:8892')).toBe('http://localhost:8892/support')
    expect(onBase('https://headsup-margin.vercel.app/support', null)).toBe('https://headsup-margin.vercel.app/support')
  })
})

describe("Margin's listing kit", () => {
  const listing = parseListing(readFileSync(resolve(APP, 'docs/hub-listing.md'), 'utf8'))
  const app = JSON.parse(readFileSync(resolve(APP, 'app.json'), 'utf8')) as { name: string; tagline: string; description: string; permissions: Array<{ name: string; desc: string }> }

  it('fits the pack and upload limits: the store description from docs/hub/description.txt, every permission text, the release notes', () => {
    const description = readFileSync(resolve(APP, 'docs/hub/description.txt'), 'utf8').trim()
    expect(textProblems({ name: app.name, tagline: app.tagline, description })).toEqual([])
    expect(textProblems({ name: app.name, tagline: app.tagline, description: app.description })).toEqual([])
    for (const p of app.permissions) expect(limitProblems(p.name, p.desc, LIMITS.permission), p.name).toEqual([])
    expect(limitProblems('release notes', readFileSync(resolve(APP, 'docs/hub/release-notes.txt'), 'utf8'), LIMITS.changelog)).toEqual([])
    // Margin is a Binance spot testnet app: the optional Hyperliquid venue is not in the listing.
    expect(description).not.toMatch(/hyperliquid/i)
  })

  it('lists seven real lens frames, the cover first, each 576x288 with the lens black transparent, and a valid icon', () => {
    expect(listing.shots).toHaveLength(SHOT_COUNT)
    // The seven files the portal takes sit together in docs/hub/shots; nothing from a DEMO walk.
    for (const shot of listing.shots) expect(shot, shot).toMatch(/^hub\/shots\/0[1-7]-[a-z-]+\.png$/)
    expect(listing.shots.join()).not.toMatch(/demo/i)
    expect(listing.cover).toBe(listing.shots[0])
    expect(listing.pending).toEqual([])
    for (const shot of listing.shots) expect(shotProblems(readFileSync(resolve(APP, 'docs', shot))), shot).toEqual([])
    expect(iconProblems(readFileSync(resolve(APP, 'docs', listing.icon ?? 'missing')))).toEqual([])
  })

  it('names the public privacy and support pages of the deployed server', () => {
    expect(listing.privacyUrl).toBe('https://headsup-margin.vercel.app/privacy')
    expect(listing.supportUrl).toBe('https://headsup-margin.vercel.app/support')
  })
})
