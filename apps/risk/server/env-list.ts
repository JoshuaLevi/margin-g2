// Every variable the server reads; check-setup.ts, .env.example and SETUP.md follow this list.

/** Without these the real path cannot run (DEMO mode needs none of them). */
export const REQUIRED_ENV: readonly string[] = ['BINANCE_TESTNET_API_KEY', 'BINANCE_TESTNET_API_SECRET', 'OPENROUTER_API_KEY']

/** Optional: defaults are sensible, or the phone page sets them. */
export const OPTIONAL_ENV: readonly string[] = [
  'ACCESS_CODE',
  'JURY_ACCESS_CODE',
  'DATA_ENCRYPTION_KEY',
  'MARGIN_DEVICE_DAILY_AI_CALLS',
  'MARGIN_DAILY_AI_CALLS',
  'BINANCE_MARKET',
  'BINANCE_FUTURES_HOST',
  'BINANCE_SYMBOLS',
  'RISK_MAX_ORDER_USD',
  'SUPABASE_URL',
  'SUPABASE_SERVICE_ROLE_KEY',
  'SUPABASE_KV_TABLE',
  'ALLOWED_ORIGINS',
  'MARGIN_README_URL',
  'MARGIN_SUPPORT_URL',
  'MARGIN_SETUP_VIDEO_URL',
]

/**
 * The read-only Hyperliquid venue, off by default and not part of Margin's submission (Track 3,
 * Binance). ENABLE_HYPERLIQUID=1 turns it on; check:setup lists these only then.
 */
export const HYPERLIQUID_ENV: readonly string[] = ['ENABLE_HYPERLIQUID', 'HYPERLIQUID_ADDRESS']

