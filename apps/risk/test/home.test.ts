// The home page at /: anyone can read what Margin is before they connect, with no device and
// nothing secret on it. Every other unknown path stays a JSON 404.
import { describe, expect, it } from 'vitest'
import { memoryStore } from '@headsup/server/store'
import { createApp } from '../server/app'
import { NOW } from './fixtures'

const SECRETS = { ACCESS_CODE: 'margin-test-access-code-4kZ', BINANCE_TESTNET_API_KEY: 'test-api-key-1234567890', BINANCE_TESTNET_API_SECRET: 'test-api-secret-0987654321', OPENROUTER_API_KEY: 'sk-or-test-home-page-key', SUPABASE_SERVICE_ROLE_KEY: 'test-service-role-key-home' }
const appWith = (env: Record<string, string> = {}) => createApp({ store: memoryStore(), env: { ...SECRETS, VERCEL: '1', ...env }, now: () => NOW })

describe('home page', () => {
  it('says what Margin is, that it is testnet only, and links the privacy page and the Try-it steps, without a device', async () => {
    const res = await appWith().request('/')
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toMatch(/^text\/html/)
    expect(res.headers.get('content-security-policy')).toBe("default-src 'none'; style-src 'unsafe-inline'")
    const html = await res.text()
    for (const words of ['<h1>Margin</h1>', 'Binance spot testnet', 'never real money', 'voice never confirms', 'href="/privacy"', 'href="#try"', 'id="try"', 'npm run verify:sim', 'testnet.binance.vision']) {
      expect(html, words).toContain(words)
    }
    // Margin is a Binance spot testnet app: the optional Hyperliquid venue is not mentioned.
    expect(html).not.toMatch(/hyperliquid/i)
    expect(html).not.toMatch(/20\d\d/)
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
