// The contract between the server and the glasses app. Pure types, shared by both sides.

export type VenueId = 'binance' | 'hyperliquid' | 'demo'
export type Side = 'long' | 'short'

/** What guards the position: a liquidation price (leverage), a stop order (spot), or nothing. */
export interface RiskLine {
  readonly kind: 'liq' | 'stop' | 'none'
  readonly price: number | null
  /** Fraction of the mark price left before the line is hit (0.041 = 4.1 %), null when unknown. */
  readonly distance: number | null
  /** Units the line covers: the whole position for liquidation, the stops' own quantity on spot. */
  readonly quantity?: number | null
  /** Quote money between the mark and the line for those units: what a stop that fires now would cost. */
  readonly amount?: number | null
}

export interface CandleBar {
  readonly open: number
  readonly high: number
  readonly low: number
  readonly close: number
}

/** The newest closed candles (20 of 5 minutes on the exchanges). */
export interface CandleSeries {
  /** Changes only when a new candle closes, so the chart redraws once per candle. */
  readonly key: string
  readonly candles: readonly CandleBar[]
}

export interface PositionView {
  /** Stable across polls: "binance:BTCUSDT", "hyperliquid:ETH", "demo:BTC". */
  readonly id: string
  readonly venue: VenueId
  /** Where a write would go: "Binance TESTNET", "Hyperliquid", "Binance DEMO". */
  readonly venueLabel: string
  /** Short safety badge for the lens: "TESTNET", "READ-ONLY", "DEMO". */
  readonly badge: string
  /** Only Binance testnet and the DEMO venue take orders. Hyperliquid is read-only. */
  readonly writable: boolean
  readonly symbol: string
  readonly quote: string
  readonly side: Side
  readonly size: number
  readonly sizeText: string
  readonly entryPrice: number | null
  readonly markPrice: number
  /** The hero number. Spot: since this trading session started. Futures and Hyperliquid: against the entry. */
  readonly pnl: number | null
  readonly pnlPct: number | null
  /** "entry": against the entry price; "session": since this trading session started. */
  readonly pnlBasis: 'entry' | 'session' | null
  /** Against the cost basis: the exchange's number on futures and Hyperliquid, your own fills on spot (null when they do not explain the holding). */
  readonly entryPnl: number | null
  readonly entryPnlPct: number | null
  readonly leverage: number | null
  /** "spot" for Binance spot holdings (the fallback), "cross" or "isolated" for perps. */
  readonly marginMode: 'spot' | 'cross' | 'isolated'
  readonly marginUsed: number | null
  readonly risk: RiskLine
  /** Your open stop and take profit, when the venue reports them (Binance, DEMO). */
  readonly stopPrice: number | null
  readonly takeProfitPrice: number | null
  readonly chart: CandleSeries | null
}

export interface SourceStatus {
  readonly venue: VenueId
  readonly label: string
  readonly configured: boolean
  readonly ok: boolean
  /** Plain words for the lens and the phone page; never contains a secret. */
  readonly message: string | null
}

export type Corner = 'pnl' | 'risk'

export interface Settings {
  /** Alert when the risk line is this close, in percent of the price. */
  readonly thresholdPct: number
  /** Largest order Margin will place, in quote currency (USDT). */
  readonly capUsd: number
  /** Hyperliquid address set on the phone page; null falls back to HYPERLIQUID_ADDRESS. */
  readonly hlAddress: string | null
  /** What the quiet page shows in its corner. */
  readonly corner: Corner
}

export interface PositionsResponse {
  readonly positions: readonly PositionView[]
  readonly sources: readonly SourceStatus[]
  readonly settings: Settings
  readonly demo: boolean
  readonly serverTime: number
}

export type Intent =
  | { readonly kind: 'close'; readonly fraction: number }
  | { readonly kind: 'stop'; readonly price: number }
  | { readonly kind: 'takeProfit'; readonly price: number }
  | { readonly kind: 'cancel' }

/** What the lens shows on the confirm card. Plain words, Trust Wallet style. */
export interface PlanView {
  readonly id: string
  readonly positionId: string
  readonly kind: 'close' | 'stop' | 'takeProfit'
  readonly venueLabel: string
  readonly badge: string
  /** "Close 0.125 BTC long on TESTNET?" */
  readonly question: string
  /** "Market sell · reduce-only · ~7,700 USDT" */
  readonly detail: string
  /** "Cancels your stop at 58,850 first", or null. */
  readonly note: string | null
  /** The size cap this plan was checked against, shown on the card. */
  readonly capUsd: number
  /** The new stop or take-profit price, for the chart on the card; null for a close. */
  readonly level: number | null
  readonly quote: string
  readonly expiresAt: number
}

export type Interpretation =
  | { readonly kind: 'plan'; readonly heard: string | null; readonly plan: PlanView }
  /** Unclear: ask again. */
  | { readonly kind: 'ask'; readonly heard: string | null; readonly message: string }
  /** Clear but not allowed (read-only, cap, too small). */
  | { readonly kind: 'refused'; readonly heard: string | null; readonly message: string }
  | { readonly kind: 'cancelled'; readonly heard: string | null }

/** A stop or take profit Margin set again after a partial close, or could not. */
export interface ProtectionResult {
  readonly kind: 'stop' | 'takeProfit'
  readonly stopPrice: number
  readonly quantity: string
  readonly ok: boolean
  /** The venue's own id and status for the order placed again, when it answered. */
  readonly orderId?: number
  readonly status?: string
}

export type ExecResult =
  | {
      readonly kind: 'filled'
      readonly side: 'BUY' | 'SELL'
      readonly quantity: string
      readonly symbol: string
      readonly avgPrice: number
      readonly notional: number
      readonly quote: string
      readonly venueLabel: string
      /** Protective orders placed again for what stays open (spot close half); empty when none were touched. */
      readonly protection: readonly ProtectionResult[]
      /** The venue's own order id and status ("FILLED"), so the lens shows what allOrders lists. */
      readonly orderId?: number
      readonly status?: string
    }
  | {
      readonly kind: 'set'
      readonly what: 'stop' | 'takeProfit'
      readonly stopPrice: number
      readonly quantity: string
      readonly symbol: string
      readonly venueLabel: string
      /** The venue's own order id and status ("NEW"); on futures the conditional order's algo id. */
      readonly orderId?: number
      readonly status?: string
    }

export interface ActionEntry {
  readonly at: number
  /** "voice", "menu", "alert". */
  readonly source: string
  readonly text: string
  readonly result: string
}

export interface SetupStatus {
  readonly binance: { readonly configured: boolean; readonly market: 'futures' | 'spot'; readonly ok: boolean | null; readonly message: string | null; readonly host: string }
  /** Whose testnet account this device trades: its own key, the server's shared one, or none yet. */
  readonly account: 'own' | 'shared' | 'none'
  /** The device's own key, as the phone page may see it: the last four characters only. */
  readonly ownKey: { readonly hint: string; readonly savedAt: number } | null
  /** Whether this server can keep own keys (sealed with DATA_ENCRYPTION_KEY). */
  readonly ownKeys: { readonly ready: boolean; readonly problem: string | null }
  /** null while the Hyperliquid venue is off (ENABLE_HYPERLIQUID, the default). */
  readonly hyperliquid: { readonly address: string | null; readonly from: 'phone' | 'env' | null; readonly ok: boolean | null; readonly message: string | null } | null
  readonly openrouter: { readonly configured: boolean }
  readonly symbols: readonly string[]
  readonly capMaxUsd: number
  readonly settings: Settings
}
