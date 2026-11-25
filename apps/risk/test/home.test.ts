// The home page at /: a wearer reads how to set Margin up on the G2 before they connect, with no
// device and nothing secret on it; the developer path stays below. Every other unknown path stays
// a JSON 404.
import { describe, expect, it } from 'vitest'
import { memoryStore } from '@headsup/server/store'
import { createApp } from '../server/app'
import { NOW } from './fixtures'

const SECRETS = { ACCESS_CODE: 'margin-test-access-code-4kZ', BINANCE_TESTNET_API_KEY: 'test-api-key-1234567890', BINANCE_TESTNET_API_SECRET: 'test-api-secret-0987654321', OPENROUTER_API_KEY: 'sk-or-test-home-page-key', SUPABASE_SERVICE_ROLE_KEY: 'test-service-role-key-home' }
const appWith = (env: Record<string, string> = {}) => createApp({ store: memoryStore(), env: { ...SECRETS, VERCEL: '1', ...env }, now: () => NOW })

describe('home page', () => {
  it('says what Margin is, that it is testnet only, and links setup, support, privacy and the developer path, without a device', async () => {
    const res = await appWith().request('/')
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toMatch(/^text\/html/)
    expect(res.headers.get('content-security-policy')).toBe("default-src 'none'; style-src 'unsafe-inline'")
    const html = await res.text()
    for (const words of ['<h1>Margin</h1>', 'Binance spot testnet', 'never real money', 'voice never confirms', 'href="#setup"', 'href="/support"', 'href="/privacy"', 'href="#developers"', 'id="developers"', 'npm run verify:sim', 'testnet.binance.vision']) {
      expect(html, words).toContain(words)
    }
    // Margin is a Binance spot testnet app: the optional Hyperliquid venue is not mentioned.
    expect(html).not.toMatch(/hyperliquid/i)
    expect(html).not.toMatch(/20\d\d/)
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

  it('leaves every other unknown path a JSON 404', async () => {
    for (const path of ['/nope', '/index.html', '/api/unknown']) {
      const res = await appWith().request(path)
      expect(res.status, path).toBe(404)
      expect(res.headers.get('content-type'), path).toMatch(/^application\/json/)
    }
  })
})
