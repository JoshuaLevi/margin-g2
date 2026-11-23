// Testnet only, enforced in code. Every Binance request goes through assertTestnetUrl; there is
// no setting, variable or flag that points Margin at a real Binance account.
//
// Spot testnet (the main path, BINANCE_MARKET=spot or unset; keys via a GitHub login):
//   REST          https://testnet.binance.vision/api
//   market WS     wss://stream.testnet.binance.vision/ws
//   WS API        wss://ws-api.testnet.binance.vision/ws-api/v3 (user data: userDataStream.subscribe)
// USD-M futures testnet (optional, BINANCE_MARKET=futures; keys from a Binance login, which Binance
// refuses in some countries, the Netherlands among them). Hosts from the official docs
// (developers.binance.com, USD-M futures "General Info") and Binance's own connector (@binance/common):
//   REST          https://demo-fapi.binance.com        (docs: "REST base url for testnet"; connector: DEMO)
//   REST          https://testnet.binancefuture.com    (connector: TESTNET; same API, see BINANCE_FUTURES_HOST)
//   market WS     wss://demo-fstream.binance.com (docs), wss://fstream.binancefuture.com (connector)
//   WS API        wss://testnet.binancefuture.com/ws-fapi/v1 (connector), for user data
// Margin polls REST because the deployed server is a Vercel function that cannot hold a socket.

export const FUTURES_TESTNET_REST = {
  demo: 'https://demo-fapi.binance.com',
  testnet: 'https://testnet.binancefuture.com',
} as const
export type FuturesHost = keyof typeof FUTURES_TESTNET_REST

export const SPOT_TESTNET_REST = 'https://testnet.binance.vision'
export const SPOT_TESTNET_STREAM = 'wss://stream.testnet.binance.vision/ws'
export const SPOT_TESTNET_WS_API = 'wss://ws-api.testnet.binance.vision/ws-api/v3'
export const FUTURES_TESTNET_STREAMS: readonly string[] = ['wss://demo-fstream.binance.com', 'wss://fstream.binancefuture.com']
export const FUTURES_TESTNET_WS_API = 'wss://testnet.binancefuture.com/ws-fapi/v1'

const ALLOWED = new Set([
  FUTURES_TESTNET_REST.demo,
  FUTURES_TESTNET_REST.testnet,
  ...FUTURES_TESTNET_STREAMS,
  'wss://testnet.binancefuture.com',
  SPOT_TESTNET_REST,
  'wss://stream.testnet.binance.vision',
  'wss://ws-api.testnet.binance.vision',
])

/** Hosts that move real money. Named so the refusal says exactly what was blocked. */
export const MAINNET_HOSTS: readonly string[] = [
  'api.binance.com',
  'api1.binance.com',
  'api2.binance.com',
  'api3.binance.com',
  'api4.binance.com',
  'api-gcp.binance.com',
  'fapi.binance.com',
  'dapi.binance.com',
  'papi.binance.com',
  'eapi.binance.com',
  'stream.binance.com',
  'fstream.binance.com',
  'ws-api.binance.com',
  'ws-fapi.binance.com',
  'api.binance.us',
]

export class NotTestnetError extends Error {
  constructor(readonly url: string) {
    super(`Refused: ${hostOf(url)} is not a Binance testnet. Margin only trades on demo-fapi.binance.com, testnet.binancefuture.com or testnet.binance.vision.`)
    this.name = 'NotTestnetError'
  }
}

function hostOf(url: string): string {
  try {
    return new URL(url).host || url
  } catch {
    return 'that address'
  }
}

/** Returns the parsed URL when it is a Binance testnet origin, throws NotTestnetError otherwise. */
export function assertTestnetUrl(url: string): URL {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    throw new NotTestnetError(url)
  }
  const origin = `${parsed.protocol}//${parsed.host}`
  if (parsed.username || parsed.password || !ALLOWED.has(origin)) throw new NotTestnetError(url)
  return parsed
}

export function isTestnetUrl(url: string): boolean {
  try {
    assertTestnetUrl(url)
    return true
  } catch {
    return false
  }
}

/** BINANCE_FUTURES_HOST: "demo" (default, the docs' testnet URL) or "testnet". Anything else is refused. */
export function futuresHost(raw: string | undefined): FuturesHost {
  const value = (raw ?? '').trim().toLowerCase()
  if (value === '' || value === 'demo') return 'demo'
  if (value === 'testnet') return 'testnet'
  throw new NotTestnetError(value)
}
