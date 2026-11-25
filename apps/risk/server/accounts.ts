// Which Binance testnet account a request trades on. A device's own key always wins; without one,
// a device admitted with the access code (or any device on a Mac without a code) uses the server's
// shared account. Each confirm card remembers its account (`ref`), so a Yes after the key changed
// sends nothing.
import type { BinanceKeys } from './binance/client'
import { keyFingerprint } from './keys'
import type { Venue } from './venues'

export type AccountKind = 'own' | 'shared' | 'none'

export type Account =
  | { readonly kind: 'own'; readonly ref: string; readonly venue: Venue }
  | { readonly kind: 'shared'; readonly ref: 'shared'; readonly venue: Venue }
  | { readonly kind: 'none'; readonly ref: null; readonly venue: null }

export const NO_ACCOUNT: Account = { kind: 'none', ref: null, venue: null }

/** At most this many own-key venues per server instance; the oldest goes first. */
export const VENUE_CACHE_SIZE = 100

/**
 * Own-key venues kept per instance, so each key keeps its caches (exchange rules, candles, fills)
 * between the lens's polls. Keyed by the key's fingerprint, never by the key itself.
 */
export function ownVenues(make: (keys: BinanceKeys) => Venue, size = VENUE_CACHE_SIZE) {
  const venues = new Map<string, Venue>()
  return {
    get(keys: BinanceKeys): { ref: string; venue: Venue } {
      const ref = keyFingerprint(keys)
      let venue = venues.get(ref)
      if (venue) venues.delete(ref)
      else venue = make(keys)
      venues.set(ref, venue)
      while (venues.size > size) venues.delete(venues.keys().next().value as string)
      return { ref, venue }
    },
    forget(keys: BinanceKeys): void {
      venues.delete(keyFingerprint(keys))
    },
  }
}
