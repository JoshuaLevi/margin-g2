// Margin: glasses entry. The shell (packages/core) handles the bridge, the beat, gestures and
// the exit dialog; the controller runs the trading session; phone.ts draws the phone page.
import { startShell } from '@headsup/core/app/shell'
import { memoryStore } from '@headsup/core/app/storage'
import { APP_NAME } from '../shared/brand'
import { connectApi, type Api } from './api'
import { isDemo, LOG_PREFIX } from './config'
import { createMarginApp, TEXT_PRIORITY } from './controller'
import { startPhonePage } from './phone'

const urlDemo = isDemo()
document.title = urlDemo ? `${APP_NAME} DEMO` : APP_NAME
/** DEMO chosen on the phone page, kept in host storage: a packed app has no URL to add ?demo=1 to. */
const DEMO_KEY = 'margin.demo'

/**
 * ?preview=phone: the phone page alone in any browser (no glasses, no bridge), as a fresh device
 * against the running server; with ?demo=1 on made-up data. Used by npm run shot:phone. The DEMO
 * buttons switch the URL, so the preview shows the same sections as the packed app.
 */
function previewPhone(root: HTMLElement): void {
  const store = memoryStore()
  let pending: Promise<Api> | null = null
  const switchDemo = (on: boolean) => location.assign(on ? '?demo=1&preview=phone' : '?preview=phone')
  startPhonePage(root, () => (pending ??= connectApi(store)), urlDemo, switchDemo)
}

const previewRoot = new URLSearchParams(location.search).get('preview') === 'phone' ? document.getElementById('app') : null
if (previewRoot) previewPhone(previewRoot)
else void startShell({
  prefix: LOG_PREFIX,
  pace: { priority: TEXT_PRIORITY },
  create: async (ctx) => {
    // One device secret for the lens and the phone page; a failed attempt is retried by the next call.
    let pending: Promise<Api> | null = null
    const connect = (): Promise<Api> => {
      pending ??= connectApi(ctx.store).catch((error: unknown) => {
        pending = null
        throw error
      })
      return pending
    }
    const demo = urlDemo || (await ctx.store.get(DEMO_KEY).catch(() => null)) === '1'
    if (demo) document.title = `${APP_NAME} DEMO`
    // The URL's DEMO (simulator, dev pages) stays on; the phone page's choice can be turned off again.
    const switchDemo = urlDemo
      ? undefined
      : (on: boolean) =>
          void ctx.store
            .set(DEMO_KEY, on ? '1' : '')
            .catch((error: unknown) => ctx.log.warn(`demo switch not saved: ${error instanceof Error ? error.message : String(error)}`))
            .finally(() => location.reload())
    const root = document.getElementById('app')
    if (root) startPhonePage(root, connect, demo, switchDemo)
    return createMarginApp({ log: ctx.log, mic: ctx.mic, images: ctx.images, requestRender: ctx.requestRender, now: ctx.now, connect, timer: ctx.startTimer, demo })
  },
})
