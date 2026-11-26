// The home page at /: a wearer reads how to set Margin up on the G2 before they connect, with no
// device and nothing secret on it; the developer path stays below. Every other unknown path stays
// a JSON 404.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { memoryStore } from '@headsup/server/store'
import { createApp } from '../server/app'
import { SITE_ASSETS } from '../server/site-assets.gen'
import { SITE_SOURCES } from '../server/site-sources'
import { NOW } from './fixtures'

const APP = resolve(import.meta.dirname, '..')

const SECRETS = { ACCESS_CODE: 'margin-test-access-code-4kZ', BINANCE_TESTNET_API_KEY: 'test-api-key-1234567890', BINANCE_TESTNET_API_SECRET: 'test-api-secret-0987654321', OPENROUTER_API_KEY: 'sk-or-test-home-page-key', SUPABASE_SERVICE_ROLE_KEY: 'test-service-role-key-home' }
const appWith = (env: Record<string, string> = {}) => createApp({ store: memoryStore(), env: { ...SECRETS, VERCEL: '1', ...env }, now: () => NOW })

describe('home page', () => {
  it('says what Margin is, that it is testnet only, and links setup, support, privacy and the developer path, without a device', async () => {
    const res = await appWith().request('/')
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toMatch(/^text\/html/)
    expect(res.headers.get('content-security-policy')).toBe("default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; font-src 'self'")
    const html = await res.text()
    for (const words of ['<h1>Margin</h1>', 'Binance spot testnet', 'never real money', 'voice never confirms', 'href="#setup"', 'href="/support"', 'href="/privacy"', 'href="#developers"', 'id="developers"', 'npm run verify:sim', 'testnet.binance.vision']) {
      expect(html, words).toContain(words)
    }
    // Margin is a Binance spot testnet app: the optional Hyperliquid venue is not mentioned.
    expect(html).not.toMatch(/hyperliquid/i)
    expect(html).not.toMatch(/20\d\d/)
    // The hero action names the beta honestly; the safety section says testnet, keys and no advice.
    for (const words of ['On Even Hub (beta)</a>', 'href="https://hub.evenrealities.com/landing?package_id=ai.forgewise.margin"', 'Not financial advice', 'You hold your key', 'Testnet in the demo', 'has not yet been tested on G2 hardware']) expect(html, words).toContain(words)
    // The measured numbers are the README's: each latency row's p50, p95 and n, and the refusal count.
    const readme = readFileSync(resolve(APP, 'README.md'), 'utf8')
    const latency = [...readme.matchAll(/^\| (Voice to card|Yes to FILLED|Yes to a stop set)[^|]*\| ([\d.]+ s) \| ([\d.]+ s) \| (\d+) \|$/gm)]
    expect(latency.map((m) => m[1])).toEqual(['Voice to card', 'Yes to FILLED', 'Yes to a stop set'])
    for (const [row, , p50, p95, n] of latency) expect(html, row).toMatch(new RegExp(`<td class="n">${p50}</td><td class="n">${p95}</td><td class="n">${n}</td>`))
    const refused = /Tried on the deployed server: (\d+)\/(\d+) refused/.exec(readme)
    expect(refused, 'the README names the refusal count').not.toBeNull()
    expect(html).toContain(`${refused![1]} of ${refused![2]} refused`)
    // Every image on the page is one the server serves, with a text alternative.
    const images = [...html.matchAll(/<img src="([^"]+)"[^>]*alt="([^"]*)"/g)]
    expect(images.length).toBeGreaterThanOrEqual(10)
    for (const [, src, alt] of images) {
      expect(Object.keys(SITE_SOURCES), src).toContain(src)
      expect(alt, src).not.toBe('')
    }
  })

  it('walks a wearer through five steps: the Hub beta, the glasses, the phone page, a key or the code, the first command', async () => {
    const html = await (await appWith().request('/')).text()
    const steps = /<ol class="steps">([\s\S]*?)<\/ol>/.exec(html)?.[1] ?? ''
    expect(steps.match(/<li>/g)).toHaveLength(5)
    for (const words of ['Me &gt; Beta tester', 'glasses menu', 'add your Binance testnet key or the access code on the phone page', 'Try DEMO first', 'Generate HMAC_SHA256 Key', 'Save my key', 'one signed read', 'stores it encrypted', 'the key ending in abcd', 'Remove my key', 'Forget my data', 'Unlock', 'stop at', 'tap Yes']) {
      expect(steps, words).toContain(words)
    }
  })

  it('keeps a slot for the setup video, filled only by an https MARGIN_SETUP_VIDEO_URL', async () => {
    expect(await (await appWith().request('/')).text()).toContain('A short video of these five steps follows at launch.')
    const video = 'https://videos.example.org/margin-setup'
    const html = await (await appWith({ MARGIN_SETUP_VIDEO_URL: video }).request('/')).text()
    expect(html).toContain(`<a href="${video}">Watch the setup</a>`)
    expect(html).not.toContain('follows at launch')
    const bad = await (await appWith({ MARGIN_SETUP_VIDEO_URL: 'javascript:alert(1)' }).request('/')).text()
    expect(bad).toContain('follows at launch')
    expect(bad).not.toContain('javascript:')
  })

  it('points wearers without an invitation to the support page once MARGIN_SUPPORT_URL is set', async () => {
    expect(await (await appWith().request('/')).text()).not.toContain('No invitation yet?')
    expect(await (await appWith({ MARGIN_SUPPORT_URL: 'https://github.com/someone/margin/issues' }).request('/')).text()).toContain('No invitation yet? <a href="/support">')
  })

  it('never shows a key, the access code or anything from the environment', async () => {
    const html = await (await appWith({ ALLOWED_ORIGINS: 'https://private.example.org' }).request('/')).text()
    for (const value of [...Object.values(SECRETS), 'private.example.org']) expect(html, value).not.toContain(value)
  })

  it('links the README only when MARGIN_README_URL is an https link', async () => {
    const readme = 'https://github.com/someone/margin#readme'
    expect(await (await appWith({ MARGIN_README_URL: readme }).request('/')).text()).toContain(`href="${readme}"`)
    for (const bad of ['javascript:alert(1)', 'http://plain.example.org', 'https://x.example.org/"><script>']) {
      const html = await (await appWith({ MARGIN_README_URL: bad }).request('/')).text()
      expect(html, bad).not.toContain('>README<')
      expect(html, bad).not.toContain('<script>')
    }
  })

  it('serves its fonts, lens captures and icons as embedded, and leaves every other unknown path a JSON 404', async () => {
    // The embedded copies are the files in the repo (npm run site:assets regenerates them).
    expect(Object.keys(SITE_ASSETS).sort()).toEqual(Object.keys(SITE_SOURCES).sort())
    for (const [path, from] of Object.entries(SITE_SOURCES)) {
      const bytes = readFileSync(resolve(APP, from))
      const asset = SITE_ASSETS[path as keyof typeof SITE_SOURCES]
      expect(asset.sha256, `${from}: run npm run site:assets`).toBe(createHash('sha256').update(bytes).digest('hex'))
      const res = await appWith().request(path)
      expect(res.status, path).toBe(200)
      expect(res.headers.get('content-type'), path).toBe(asset.type)
      expect(res.headers.get('content-security-policy'), path).toBe("default-src 'none'; style-src 'unsafe-inline'")
      expect(Buffer.from(await res.arrayBuffer()).equals(bytes), path).toBe(true)
    }
    for (const path of ['/nope', '/index.html', '/api/unknown', '/lens/unknown.png', '/fonts/', '/favicon.ico']) {
      const res = await appWith().request(path)
      expect(res.status, path).toBe(404)
      expect(res.headers.get('content-type'), path).toMatch(/^application\/json/)
    }
  })
})
