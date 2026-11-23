// Per-device settings (phone page), the trading session baseline, and the recent actions log.
import type { Store } from '@headsup/server/store'
import { clampThreshold, DEFAULT_THRESHOLD_PCT, MAX_THRESHOLD_PCT, MIN_THRESHOLD_PCT } from '../shared/risk'
import type { ActionEntry, Settings } from '../shared/types'
import { isAddress } from './hyperliquid'

/** Without RISK_MAX_ORDER_USD the cap can go up to this; the phone page sets the active cap below it. */
export const DEFAULT_CAP_MAX_USD = 10_000
export const MIN_CAP_USD = 10
const ACTIONS_KEPT = 20

export function capMaxFromEnv(raw: string | undefined): number {
  const n = Number(raw)
  return Number.isFinite(n) && n >= MIN_CAP_USD ? Math.floor(n) : DEFAULT_CAP_MAX_USD
}

export function defaultSettings(capMax: number): Settings {
  return { thresholdPct: DEFAULT_THRESHOLD_PCT, capUsd: capMax, hlAddress: null, corner: 'pnl' }
}

export async function loadSettings(store: Store, deviceId: string, capMax: number): Promise<Settings> {
  const saved = await store.get<Partial<Settings>>(`settings:${deviceId}`)
  const base = defaultSettings(capMax)
  if (!saved) return base
  return { ...base, ...saved, capUsd: Math.min(saved.capUsd ?? base.capUsd, capMax) }
}

export type SettingsResult = { readonly ok: true; readonly settings: Settings } | { readonly ok: false; readonly error: string }

/** Validates a partial update from the phone page against the current settings. */
export function applySettings(current: Settings, input: unknown, capMax: number): SettingsResult {
  if (!input || typeof input !== 'object') return { ok: false, error: 'send a JSON object' }
  const v = input as Record<string, unknown>
  let next: Settings = current
  if (v.thresholdPct !== undefined) {
    const n = Number(v.thresholdPct)
    if (!Number.isFinite(n) || n < MIN_THRESHOLD_PCT || n > MAX_THRESHOLD_PCT) return { ok: false, error: `threshold must be ${MIN_THRESHOLD_PCT}-${MAX_THRESHOLD_PCT} %` }
    next = { ...next, thresholdPct: clampThreshold(n) }
  }
  if (v.capUsd !== undefined) {
    const n = Number(v.capUsd)
    if (!Number.isFinite(n) || n < MIN_CAP_USD || n > capMax) return { ok: false, error: `cap must be ${MIN_CAP_USD}-${capMax} USDT (RISK_MAX_ORDER_USD sets the upper limit)` }
    next = { ...next, capUsd: Math.floor(n) }
  }
  if (v.hlAddress !== undefined) {
    const raw = typeof v.hlAddress === 'string' ? v.hlAddress.trim() : ''
    if (raw !== '' && !isAddress(raw)) return { ok: false, error: 'a Hyperliquid address is 0x and 40 hex characters' }
    next = { ...next, hlAddress: raw === '' ? null : raw }
  }
  if (v.corner !== undefined) {
    if (v.corner !== 'pnl' && v.corner !== 'risk') return { ok: false, error: 'corner is "pnl" or "risk"' }
    next = { ...next, corner: v.corner }
  }
  return { ok: true, settings: next }
}

export async function saveSettings(store: Store, deviceId: string, settings: Settings): Promise<void> {
  await store.set(`settings:${deviceId}`, settings)
}

export async function logAction(store: Store, deviceId: string, entry: ActionEntry): Promise<void> {
  const list = (await store.get<ActionEntry[]>(`actions:${deviceId}`)) ?? []
  await store.set(`actions:${deviceId}`, [entry, ...list].slice(0, ACTIONS_KEPT))
}

export async function recentActions(store: Store, deviceId: string): Promise<ActionEntry[]> {
  return (await store.get<ActionEntry[]>(`actions:${deviceId}`)) ?? []
}

/** Prices at the start of this trading session, for PnL where the entry is unknown (spot). */
export interface SessionState {
  readonly startedAt: number
  readonly baseline: Readonly<Record<string, number>>
}

export async function startSession(store: Store, deviceId: string, now: number): Promise<SessionState> {
  const state: SessionState = { startedAt: now, baseline: {} }
  await store.set(`session:${deviceId}`, state)
  return state
}

export async function loadSession(store: Store, deviceId: string, now: number): Promise<SessionState> {
  return (await store.get<SessionState>(`session:${deviceId}`)) ?? startSession(store, deviceId, now)
}

export async function saveSession(store: Store, deviceId: string, state: SessionState): Promise<void> {
  await store.set(`session:${deviceId}`, state)
}
