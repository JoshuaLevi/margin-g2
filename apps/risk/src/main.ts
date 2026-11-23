// Margin: glasses entry. The shell (packages/core) handles the bridge, the beat, gestures and
// the exit dialog; the controller runs the trading session; phone.ts draws the phone page.
import { startShell } from '@headsup/core/app/shell'
import { memoryStore } from '@headsup/core/app/storage'
import { APP_NAME } from '../shared/brand'
import { connectApi, type Api } from './api'
import { isDemo, LOG_PREFIX } from './config'
import { createMarginApp, TEXT_PRIORITY } from './controller'
import { startPhonePage } from './phone'

const demo = isDemo()
document.title = demo ? `${APP_NAME} DEMO` : APP_NAME

/** ?demo=1&preview=phone: the phone page alone in any browser (no glasses, no bridge), against the running server; as in Edge. */
function previewPhone(root: HTMLElement): void {
  const store = memoryStore()
  let pending: Promise<Api> | null = null
  startPhonePage(root, () => (pending ??= connectApi(store)), true)
}

const previewRoot = demo && new URLSearchParams(location.search).get('preview') === 'phone' ? document.getElementById('app') : null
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
    const root = document.getElementById('app')
    if (root) startPhonePage(root, connect, demo)
    return createMarginApp({ log: ctx.log, mic: ctx.mic, images: ctx.images, requestRender: ctx.requestRender, now: ctx.now, connect, timer: ctx.startTimer, demo })
  },
})
