import { describe, expect, it } from 'vitest'
import { BinanceError, buildQuery, createBinanceClient, signQuery, type BinanceClientOptions } from '../server/binance/client'
import { assertTestnetUrl, FUTURES_TESTNET_REST, FUTURES_TESTNET_STREAMS, FUTURES_TESTNET_WS_API, futuresHost, isTestnetUrl, MAINNET_HOSTS, NotTestnetError, SPOT_TESTNET_REST, SPOT_TESTNET_STREAM, SPOT_TESTNET_WS_API } from '../server/binance/guard'
import { fakeHttp } from './fake-http'

const KEYS = { apiKey: 'test-api-key-1234567890', apiSecret: 'test-api-secret-0987654321' }
const spotClient = (o: Partial<BinanceClientOptions>) => createBinanceClient({ keys: KEYS, base: SPOT_TESTNET_REST, timePath: '/api/v3/time', ...o })

describe('signature', () => {
  it('matches the example in the Binance docs (HMAC SHA256, hex)', () => {
    const secret = 'NhqPtmdSJYdKjVHjA7PZj4Mge3R5YNiP1e3UZjInClVN65XAbvqqM6A7H5fATj0j'
    const query = 'symbol=LTCBTC&side=BUY&type=LIMIT&timeInForce=GTC&quantity=1&price=0.1&recvWindow=5000&timestamp=1499827319559'
    expect(signQuery(query, secret)).toBe('c8db56825ae71d6d79447849e617115f4a920fa2acdcab2b053c4b2838bd6b71')
  })

  it('builds the query in insertion order and skips undefined', () => {
    expect(buildQuery({ symbol: 'BTCUSDT', side: 'SELL', x: undefined, quantity: '0.125', reduce: true })).toBe('symbol=BTCUSDT&side=SELL&quantity=0.125&reduce=true')
    expect(buildQuery({ symbols: JSON.stringify(['BTCUSDT', 'ETHUSDT']) })).toBe('symbols=%5B%22BTCUSDT%22%2C%22ETHUSDT%22%5D')
  })
})

describe('testnet-only guard', () => {
  it('allows only the futures and spot testnet hosts', () => {
    const allowed = [FUTURES_TESTNET_REST.demo, `${FUTURES_TESTNET_REST.demo}/fapi/v1/order?x=1`, FUTURES_TESTNET_REST.testnet, ...FUTURES_TESTNET_STREAMS, FUTURES_TESTNET_WS_API, SPOT_TESTNET_REST, `${SPOT_TESTNET_REST}/api/v3/order?x=1`, SPOT_TESTNET_STREAM, SPOT_TESTNET_WS_API]
    for (const url of allowed) expect(isTestnetUrl(url), url).toBe(true)
  })

  it('refuses every mainnet host, look-alikes, plain http and credentials in the URL', () => {
    for (const host of MAINNET_HOSTS) expect(() => assertTestnetUrl(`https://${host}/fapi/v1/order`)).toThrow(NotTestnetError)
    for (const url of [
      'https://testnet.binance.vision.evil.example/api',
      'https://demo-fapi.binance.com.evil.example/fapi/v1/order',
      'https://evil.example/testnet.binance.vision',
      'http://testnet.binance.vision/api',
      'http://demo-fapi.binance.com/fapi/v1/order',
      'https://user:pw@demo-fapi.binance.com/fapi',
      'https://demo.binance.com/en/futures',
      'not a url',
    ])
      expect(isTestnetUrl(url), url).toBe(false)
    expect(() => assertTestnetUrl('https://fapi.binance.com/fapi/v1/order')).toThrow(/fapi\.binance\.com is not a Binance testnet/)
  })

  it('will not even build a client for a mainnet base URL, and BINANCE_FUTURES_HOST takes only the two testnets', () => {
    expect(() => spotClient({ base: 'https://api.binance.com' })).toThrow(NotTestnetError)
    expect(() => createBinanceClient({ keys: KEYS, base: 'https://fapi.binance.com', timePath: '/fapi/v1/time' })).toThrow(NotTestnetError)
    expect(futuresHost(undefined)).toBe('demo')
    expect(futuresHost(' Testnet ')).toBe('testnet')
    expect(() => futuresHost('fapi.binance.com')).toThrow(NotTestnetError)
  })
})

describe('signed requests', () => {
  it('sends key in the header, timestamp, recvWindow and the signature last', async () => {
    const http = fakeHttp({ 'GET testnet.binance.vision/api/v3/account': () => ({ balances: [] }) })
    const client = spotClient({ fetch: http.fetch, now: () => 1_700_000_000_000 })
    await client.signed('GET', '/api/v3/account', { omitZeroBalances: true })
    const call = http.calls[0]!
    expect(call.headers['X-MBX-APIKEY']).toBe(KEYS.apiKey)
    const raw = call.url.search.slice(1)
    expect(raw).toMatch(/^omitZeroBalances=true&recvWindow=5000&timestamp=1700000000000&signature=[0-9a-f]{64}$/)
    const [unsigned, signature] = raw.split('&signature=')
    expect(signature).toBe(signQuery(unsigned!, KEYS.apiSecret))
    expect(call.url.toString()).not.toContain(KEYS.apiSecret)
  })

  it('retries once with the server time after -1021 (clock out of recvWindow)', async () => {
    let tries = 0
    const http = fakeHttp({
      'GET testnet.binance.vision/api/v3/account': () => (++tries === 1 ? { status: 400, body: { code: -1021, msg: 'Timestamp for this request is outside of the recvWindow.' } } : { balances: [] }),
      'GET testnet.binance.vision/api/v3/time': () => ({ serverTime: 1_700_000_009_000 }),
    })
    const client = spotClient({ fetch: http.fetch, now: () => 1_700_000_000_000 })
    await client.signed('GET', '/api/v3/account')
    expect(tries).toBe(2)
    expect(http.calls[2]!.url.searchParams.get('timestamp')).toBe('1700000009000')
  })

  it('maps key errors to plain words and never puts a secret in a message', async () => {
    const http = fakeHttp({
      'GET testnet.binance.vision/api/v3/account': () => ({ status: 401, body: { code: -2015, msg: `Invalid API-key ${KEYS.apiKey}, IP, or permissions for action.` } }),
      'POST testnet.binance.vision/api/v3/order': () => ({ status: 400, body: { code: -1013, msg: `Filter failure: LOT_SIZE ${KEYS.apiSecret}` } }),
    })
    const client = spotClient({ fetch: http.fetch })
    const a = (await client.signed('GET', '/api/v3/account').catch((e: unknown) => e)) as BinanceError
    const b = (await client.signed('POST', '/api/v3/order', { symbol: 'BTCUSDT' }).catch((e: unknown) => e)) as BinanceError
    expect(a).toBeInstanceOf(BinanceError)
    expect(a.message).toMatch(/refused the API key/)
    expect(b.message).toMatch(/Filter failure: LOT_SIZE \*\*\*/)
    for (const e of [a, b]) {
      expect(e.message).not.toContain(KEYS.apiKey)
      expect(e.message).not.toContain(KEYS.apiSecret)
    }
  })

  it('says plainly when the testnet cannot be reached and when keys are missing', async () => {
    const down = spotClient({ fetch: async () => Promise.reject(new TypeError('fetch failed')) })
    await expect(down.signed('GET', '/api/v3/account')).rejects.toThrow('Binance testnet could not be reached')
    const noKeys = spotClient({ keys: null, fetch: fakeHttp({}).fetch })
    await expect(noKeys.signed('GET', '/api/v3/account')).rejects.toThrow(/keys are not set/)
  })
})
