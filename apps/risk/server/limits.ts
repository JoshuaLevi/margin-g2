// A daily budget for the calls that cost money: OpenRouter, for the transcript of a spoken command
// and the AI fallback parser. A device with its own Binance key needs no access code, so anyone
// may pair one; the budget keeps them from draining the shared OpenRouter key. One unit per call,
// per device and for the whole server, per UTC day, counted in the store with its atomic update so
// every Vercel instance sees the same count and two requests at once never both get the last unit.
import type { OpenRouter } from '@headsup/server/openrouter'
import type { Store } from '@headsup/server/store'

export const DEVICE_AI_CALLS_PER_DAY = 50
export const AI_CALLS_PER_DAY = 300
export const DAILY_VOICE_LIMIT = 'Daily voice limit reached. The menu still has Close half and Close all.'

const utcDay = (ms: number): string => new Date(ms).toISOString().slice(0, 10)

/** A whole number of at least 1 from the environment, or the default. */
export function limitFromEnv(raw: string | undefined, fallback: number): number {
  const n = Number(raw)
  return Number.isInteger(n) && n >= 1 ? n : fallback
}

export interface AiBudget {
  /** Takes one unit for this device; false when the device or the server used up today's budget. */
  take(deviceId: string): Promise<boolean>
}

export function createAiBudget(store: Store, now: () => number, limits: { perDevice: number; perDay: number }): AiBudget {
  /** One unit from a counter, unless it reached max. The flag is set by the run whose write landed. */
  async function takeOne(key: string, max: number): Promise<boolean> {
    let took = false
    await store.update<number>(key, (current) => {
      const n = typeof current === 'number' ? current : 0
      took = n < max
      return took ? n + 1 : null
    })
    return took
  }
  async function giveBack(key: string): Promise<void> {
    await store.update<number>(key, (current) => (typeof current === 'number' && current > 0 ? current - 1 : null))
  }
  return {
    async take(deviceId) {
      const day = utcDay(now())
      const server = `count:ai:${day}`
      if (!(await takeOne(server, limits.perDay))) return false
      if (await takeOne(`count:ai:${day}:${deviceId}`, limits.perDevice)) return true
      // The device is over its own budget: the server's unit was not used.
      await giveBack(server)
      return false
    },
  }
}

/** OpenRouter behind the budget: a call over it does not reach OpenRouter and fails plainly. */
export function budgeted(ai: OpenRouter, take: () => Promise<boolean>): OpenRouter {
  return {
    async transcribe(...args) {
      if (!(await take())) return { ok: false, message: DAILY_VOICE_LIMIT, nothingHeard: false }
      return ai.transcribe(...args)
    },
    async chat(...args) {
      if (!(await take())) return { ok: false, message: DAILY_VOICE_LIMIT }
      return ai.chat(...args)
    },
  }
}
