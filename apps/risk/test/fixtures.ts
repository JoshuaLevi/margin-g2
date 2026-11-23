// Made-up answers in the exact shapes the APIs return (checked against the live public
// endpoints: testnet.binance.vision exchangeInfo/klines, api.hyperliquid.xyz
// clearinghouseState/candleSnapshot). Numbers are invented; no real account is in here.
import type { Route } from './fake-http'

export const NOW = 1_795_289_600_000

const filters = (step: string, tick: string) => [
  { filterType: 'PRICE_FILTER', minPrice: '0.01000000', maxPrice: '1000000.00000000', tickSize: tick },
  { filterType: 'LOT_SIZE', minQty: step, maxQty: '9000.00000000', stepSize: step },
  { filterType: 'NOTIONAL', minNotional: '5.00000000', applyMinToMarket: true, maxNotional: '9000000.00000000', applyMaxToMarket: false, avgPriceMins: 5 },
]

export const exchangeInfo = {
  symbols: [
    { symbol: 'BTCUSDT', status: 'TRADING', baseAsset: 'BTC', quoteAsset: 'USDT', filters: filters('0.00001000', '0.01000000') },
    { symbol: 'ETHUSDT', status: 'TRADING', baseAsset: 'ETH', quoteAsset: 'USDT', filters: filters('0.00010000', '0.01000000') },
  ],
}

export const account = {
  canTrade: true,
  balances: [
    { asset: 'BTC', free: '0.40000000', locked: '0.10000000' },
    { asset: 'ETH', free: '2.00000000', locked: '0.00000000' },
    { asset: 'USDT', free: '10000.00000000', locked: '0.00000000' },
  ],
}

export const tickers = [
  { symbol: 'BTCUSDT', price: '60000.00000000' },
  { symbol: 'ETHUSDT', price: '1700.00000000' },
]

export const btcOrders = [{ symbol: 'BTCUSDT', orderId: 4242, side: 'SELL', type: 'STOP_LOSS', stopPrice: '57000.00000000', origQty: '0.10000000', executedQty: '0.00000000', status: 'NEW' }]

export const btcTrades = [
  { symbol: 'BTCUSDT', id: 1, price: '58000.00000000', qty: '0.30000000', commission: '0.00000000', commissionAsset: 'BTC', isBuyer: true, time: NOW - 300_000 },
  { symbol: 'BTCUSDT', id: 2, price: '61000.00000000', qty: '0.20000000', commission: '0.00000000', commissionAsset: 'BTC', isBuyer: true, time: NOW - 200_000 },
]

/** [openTime, open, high, low, close, volume, closeTime, ...] like /api/v3/klines. */
export function klines(base: number, count = 31): unknown[] {
  return Array.from({ length: count }, (_, i) => {
    const open = NOW - (count - i) * 60_000
    const close = base + i * 10
    return [open, (close - 5).toFixed(8), (close + 10).toFixed(8), (close - 10).toFixed(8), close.toFixed(8), '1.0', open + 59_999, '0', 1, '0', '0', '0']
  })
}

export function spotRoutes(overrides: Record<string, Route> = {}): Record<string, Route> {
  return {
    'GET testnet.binance.vision/api/v3/exchangeInfo': () => exchangeInfo,
    'GET testnet.binance.vision/api/v3/account': () => account,
    'GET testnet.binance.vision/api/v3/ticker/price': () => tickers,
    'GET testnet.binance.vision/api/v3/openOrders': (c) => (c.url.searchParams.get('symbol') === 'BTCUSDT' ? btcOrders : []),
    'GET testnet.binance.vision/api/v3/myTrades': (c) => (c.url.searchParams.get('symbol') === 'BTCUSDT' ? btcTrades : []),
    'GET testnet.binance.vision/api/v3/klines': (c) => klines(c.url.searchParams.get('symbol') === 'BTCUSDT' ? 59_700 : 1_690),
    'DELETE testnet.binance.vision/api/v3/order': () => ({ symbol: 'BTCUSDT', orderId: 4242, status: 'CANCELED' }),
    'POST testnet.binance.vision/api/v3/order': (c) =>
      c.url.searchParams.get('type') === 'MARKET'
        ? {
            symbol: c.url.searchParams.get('symbol'),
            orderId: 9001,
            status: 'FILLED',
            executedQty: c.url.searchParams.get('quantity'),
            cummulativeQuoteQty: '14999.75000000',
            fills: [
              { price: '60000.00000000', qty: '0.15000000', commission: '0', commissionAsset: 'USDT' },
              { price: '59998.75000000', qty: '0.10000000', commission: '0', commissionAsset: 'USDT' },
            ],
          }
        : { symbol: c.url.searchParams.get('symbol'), orderId: 9002, status: 'NEW' },
    ...overrides,
  }
}

export const HL_ADDRESS = '0x00000000000000000000000000000000000000aa'

export const clearinghouse = {
  marginSummary: { accountValue: '12000.0', totalNtlPos: '30000.0', totalRawUsd: '12000.0', totalMarginUsed: '1500.0' },
  crossMarginSummary: { accountValue: '12000.0', totalNtlPos: '30000.0', totalRawUsd: '12000.0', totalMarginUsed: '1500.0' },
  crossMaintenanceMarginUsed: '300.0',
  withdrawable: '10500.0',
  assetPositions: [
    {
      type: 'oneWay',
      position: { coin: 'ETH', szi: '-4.0', leverage: { type: 'cross', value: 10 }, entryPx: '1700.0', positionValue: '6800.0', unrealizedPnl: '0.0', returnOnEquity: '0.0', liquidationPx: '1850.0', marginUsed: '680.0', maxLeverage: 25, cumFunding: { allTime: '0', sinceOpen: '0', sinceChange: '0' } },
    },
    {
      type: 'oneWay',
      position: { coin: 'BTC', szi: '0.25', leverage: { type: 'isolated', value: 20 }, entryPx: '61000.0', positionValue: '15000.0', unrealizedPnl: '-250.0', returnOnEquity: '-0.3278688525', liquidationPx: '58500.0', marginUsed: '762.5', maxLeverage: 40, cumFunding: { allTime: '0', sinceOpen: '0', sinceChange: '0' } },
    },
    {
      type: 'oneWay',
      position: { coin: 'SOL', szi: '10', leverage: { type: 'cross', value: 3 }, entryPx: '150.0', positionValue: '1500.0', unrealizedPnl: '0.0', returnOnEquity: '0.0', liquidationPx: null, marginUsed: '500.0', maxLeverage: 20, cumFunding: { allTime: '0', sinceOpen: '0', sinceChange: '0' } },
    },
  ],
  time: NOW,
}

export function hlCandles(coin: string): unknown[] {
  return Array.from({ length: 33 }, (_, i) => {
    const t = NOW - (33 - i) * 60_000
    return { t, T: t + 59_999, s: coin, i: '5m', o: String(99 + i), c: String(100 + i), h: String(101 + i), l: String(98 + i), v: '1', n: 1 }
  })
}

export function hlRoutes(state: unknown = clearinghouse): Record<string, Route> {
  return {
    'POST api.hyperliquid.xyz/info': (c) => {
      const body = JSON.parse(c.body ?? '{}') as { type: string; req?: { coin: string } }
      if (body.type === 'clearinghouseState') return state
      if (body.type === 'candleSnapshot') return hlCandles(body.req?.coin ?? 'BTC')
      return { status: 422, body: { error: 'unknown type' } }
    },
  }
}

// USD-M futures testnet, shapes from demo-fapi.binance.com exchangeInfo/klines (live, public)
// and Binance's connector types for positionRisk v3, symbolConfig and algo orders.
const futuresFilters = (step: string, tick: string, minNotional: string) => [
  { minPrice: '261.10', tickSize: tick, filterType: 'PRICE_FILTER', maxPrice: '809484' },
  { maxQty: '1000', minQty: step, filterType: 'LOT_SIZE', stepSize: step },
  { stepSize: step, maxQty: '120', filterType: 'MARKET_LOT_SIZE', minQty: step },
  { filterType: 'MAX_NUM_ORDERS', limit: 10000 },
  { filterType: 'MIN_NOTIONAL', notional: minNotional },
]

export const futuresExchangeInfo = {
  symbols: [
    { symbol: 'BTCUSDT', pair: 'BTCUSDT', contractType: 'PERPETUAL', status: 'TRADING', baseAsset: 'BTC', quoteAsset: 'USDT', marginAsset: 'USDT', filters: futuresFilters('0.0001', '0.10', '50') },
    { symbol: 'ETHUSDT', pair: 'ETHUSDT', contractType: 'PERPETUAL', status: 'TRADING', baseAsset: 'ETH', quoteAsset: 'USDT', marginAsset: 'USDT', filters: futuresFilters('0.001', '0.01', '20') },
  ],
}

const zeroPosition = { symbol: 'SOLUSDT', positionSide: 'BOTH', positionAmt: '0.000', entryPrice: '0.0', breakEvenPrice: '0.0', markPrice: '150.0', unRealizedProfit: '0.0', liquidationPrice: '0', isolatedMargin: '0', notional: '0', marginAsset: 'USDT', isolatedWallet: '0', initialMargin: '0', maintMargin: '0', positionInitialMargin: '0', openOrderInitialMargin: '0', adl: 0, bidNotional: '0', askNotional: '0', updateTime: 0 }

export const positionRisk = [
  { ...zeroPosition, symbol: 'BTCUSDT', positionAmt: '0.250', entryPrice: '62000.0', breakEvenPrice: '62031.0', markPrice: '61000.0', unRealizedProfit: '-250.00000000', liquidationPrice: '59100.0', notional: '15250', initialMargin: '762.5', maintMargin: '61', positionInitialMargin: '762.5', updateTime: NOW - 60_000 },
  { ...zeroPosition, symbol: 'ETHUSDT', positionAmt: '-4.000', entryPrice: '1700.0', breakEvenPrice: '1699.1', markPrice: '1650.0', unRealizedProfit: '200.00000000', liquidationPrice: '1850.5', isolatedMargin: '680.0', notional: '-6600', isolatedWallet: '480', initialMargin: '660', maintMargin: '33', positionInitialMargin: '660', updateTime: NOW - 60_000 },
  zeroPosition,
]

export const symbolConfig = [
  { symbol: 'BTCUSDT', marginType: 'CROSSED', isAutoAddMargin: false, leverage: 20, maxNotionalValue: '1000000' },
  { symbol: 'ETHUSDT', marginType: 'ISOLATED', isAutoAddMargin: false, leverage: 10, maxNotionalValue: '1000000' },
]

export const openAlgoOrders = [
  { algoId: 3000000123, clientAlgoId: 'a1', algoType: 'CONDITIONAL', orderType: 'STOP_MARKET', symbol: 'BTCUSDT', side: 'SELL', positionSide: 'BOTH', timeInForce: 'GTC', quantity: '0', algoStatus: 'NEW', triggerPrice: '59500.0', price: '0', workingType: 'MARK_PRICE', closePosition: true, priceProtect: true, reduceOnly: false, createTime: NOW - 30_000, updateTime: NOW - 30_000, triggerTime: 0, goodTillDate: 0 },
  { algoId: 3000000124, clientAlgoId: 'a2', algoType: 'CONDITIONAL', orderType: 'TAKE_PROFIT_MARKET', symbol: 'BTCUSDT', side: 'SELL', positionSide: 'BOTH', timeInForce: 'GTC', quantity: '0', algoStatus: 'NEW', triggerPrice: '64000.0', price: '0', workingType: 'MARK_PRICE', closePosition: true, priceProtect: true, reduceOnly: false, createTime: NOW - 30_000, updateTime: NOW - 30_000, triggerTime: 0, goodTillDate: 0 },
]

export function futuresRoutes(overrides: Record<string, Route> = {}, host = 'demo-fapi.binance.com'): Record<string, Route> {
  const routes: Record<string, Route> = {
    'GET /fapi/v1/exchangeInfo': () => futuresExchangeInfo,
    'GET /fapi/v3/positionRisk': () => positionRisk,
    'GET /fapi/v1/symbolConfig': () => symbolConfig,
    'GET /fapi/v1/openAlgoOrders': () => openAlgoOrders,
    'GET /fapi/v1/klines': (c) => klines(c.url.searchParams.get('symbol') === 'BTCUSDT' ? 60_800 : 1_640),
    'GET /fapi/v3/account': () => ({ totalWalletBalance: '5000.0', availableBalance: '3500.0', positions: [] }),
    'DELETE /fapi/v1/algoOrder': (c) => ({ algoId: Number(c.url.searchParams.get('algoId')), code: '200', msg: 'success' }),
    'POST /fapi/v1/order': (c) => ({ orderId: 777, symbol: c.url.searchParams.get('symbol'), status: 'FILLED', side: c.url.searchParams.get('side'), type: 'MARKET', origQty: c.url.searchParams.get('quantity'), executedQty: c.url.searchParams.get('quantity'), avgPrice: '60990.50', cumQuote: '7623.81', reduceOnly: true, positionSide: 'BOTH' }),
    'POST /fapi/v1/algoOrder': (c) => ({ algoId: 3000000200, algoType: 'CONDITIONAL', orderType: c.url.searchParams.get('type'), symbol: c.url.searchParams.get('symbol'), side: c.url.searchParams.get('side'), algoStatus: 'NEW', triggerPrice: c.url.searchParams.get('triggerPrice'), closePosition: true }),
    ...overrides,
  }
  return Object.fromEntries(Object.entries(routes).map(([k, v]) => [k.replace(' /', ` ${host}/`), v]))
}
