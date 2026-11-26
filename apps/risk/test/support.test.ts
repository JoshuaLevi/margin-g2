// The support page at /support: anyone can read it without a device. It links the public issue
// tracker from MARGIN_SUPPORT_URL (an https link only) and answers what comes up most.
import { describe, expect, it } from 'vitest'
import { memoryStore } from '@headsup/server/store'
import { createApp } from '../server/app'
import { NOW } from './fixtures'

const SECRETS = { ACCESS_CODE: 'margin-test-access-code-4kZ', BINANCE_TESTNET_API_KEY: 'test-api-key-1234567890', BINANCE_TESTNET_API_SECRET: 'test-api-secret-0987654321', OPENROUTER_API_KEY: 'sk-or-test-support-key', SUPABASE_SERVICE_ROLE_KEY: 'test-service-role-key-support' }
const appWith = (env: Record<string, string> = {}) => createApp({ store: memoryStore(), env: { ...SECRETS, VERCEL: '1', ...env }, now: () => NOW })
const ISSUES = 'https://github.com/someone/margin/issues'

describe('support page', () => {
  it('answers the monthly reset, "entry unknown" and foreground only, without a device, as a static page', async () => {
    const res = await appWith({ MARGIN_SUPPORT_URL: ISSUES }).request('/support')
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toMatch(/^text\/html/)
    expect(res.headers.get('content-security-policy')).toBe("default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; font-src 'self'")
    const html = await res.text()
    for (const words of ['<h1>Margin: support</h1>', 'about once a month', 'entry unknown', 'foreground only', 'refused my key', 'Binance testnet refused this key', 'Daily voice limit reached', 'Remove my key', 'Forget my data', 'Your voice never confirms', 'href="/privacy"', 'href="/"']) {
      expect(html, words).toContain(words)
    }
    expect(html).not.toMatch(/hyperliquid/i)
    expect(html).not.toMatch(/20\d\d/)
  })

  it('links the issue tracker from MARGIN_SUPPORT_URL, and warns never to post a key', async () => {
    const html = await (await appWith({ MARGIN_SUPPORT_URL: ISSUES }).request('/support')).text()
    expect(html).toContain(`href="${ISSUES}"`)
    expect(html).toContain('Never post a key, a secret or an access code.')
  })

  it('says the link follows at launch while MARGIN_SUPPORT_URL is unset or not a plain https link', async () => {
    for (const bad of [undefined, '', 'javascript:alert(1)', 'http://plain.example.org', 'https://x.example.org/"><script>']) {
      const html = await (await appWith(bad === undefined ? {} : { MARGIN_SUPPORT_URL: bad }).request('/support')).text()
      expect(html, String(bad)).toContain('The support link follows at launch.')
      expect(html, String(bad)).not.toContain('Open a support request')
      expect(html, String(bad)).not.toContain('<script>')
    }
  })

  it('never shows a key, the access code or anything else from the environment', async () => {
    const html = await (await appWith({ MARGIN_SUPPORT_URL: ISSUES, ALLOWED_ORIGINS: 'https://private.example.org' }).request('/support')).text()
    for (const value of [...Object.values(SECRETS), 'private.example.org']) expect(html, value).not.toContain(value)
  })
})
