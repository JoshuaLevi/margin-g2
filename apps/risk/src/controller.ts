// Wires the pure session machine to the world: polls the server, runs the microphone, sends
// commands and confirmed orders, animates the "Filled" frames. Everything that the machine
// decides arrives here as an effect; every answer goes back into the machine.
import type { GlassesApp } from '@headsup/core/app/shell'
import type { Logger } from '@headsup/core/app/log'
import { NOTHING_HEARD, pcmToWav } from '@headsup/core/audio/wav'
import type { MicPort } from '@headsup/core/glasses/mic'
import type { Gesture } from '@headsup/core/glasses/input'
import type { ImageSource } from '@headsup/core/glasses/images'
import { createRaster } from '@headsup/core/glasses/raster'
import type { ExecResult, Interpretation, PositionsResponse } from '../shared/types'
import { ApiError, type Api } from './api'
import { withDemo } from './config'
import { BLANK_CHART, CHART, drawChart } from './lens/chart'
import { buildScreen, demoScript, FRAME_MS, pageChart } from './lens/screens'
import * as machine from './session/machine'
import { createRecorder, MIN_PCM_BYTES } from './session/voice'

export const POLL_MS = 4_000
export const RETRY_MS = 5_000
/** The first page waits this long for data, so the wearer never sees a "Loading" page flash by. */
export const FIRST_DATA_MS = 4_000
const DEMO_LISTEN_MS = 2_500

export interface ControllerDeps {
  readonly log: Logger
  readonly mic: MicPort
  readonly images: Pick<ImageSource, 'register' | 'has'>
  readonly requestRender: () => void
  readonly now: () => number
  readonly connect: () => Promise<Api>
  /** One-shot timer on the browser's own clock (ShellContext.startTimer; SDK 0.0.16 shadow timers stall). */
  readonly timer: (fn: () => void, ms: number) => void
  readonly demo: boolean
}

/** Text containers by importance, for the shell's pacer (one text change per second; input is never paced). */
export const TEXT_PRIORITY = ['hero', 'meter', 'price', 'detail', 'corner', 'choice', 'title', 'l1', 'hint', 'head', 'l2', 'l3', 'q', 'note', 'dest'] as const

const message = (error: unknown): string => (error instanceof ApiError || error instanceof Error ? error.message : String(error))

export interface MarginApp extends GlassesApp {
  onTick(now: number): void
  state(): machine.State
}

export async function createMarginApp(deps: ControllerDeps): Promise<MarginApp> {
  const { log, demo } = deps
  let state = machine.initialState(demo, deps.now())
  let api: Api | null = null
  let lastSelected: string | null = null
  let voiceAttempt = 0
  let demoListen = 0
  let polling = false
  let pollTimerSet = false
  const recorder = createRecorder(deps.mic)
  deps.images.register(BLANK_CHART, () => createRaster(CHART.width, CHART.height))

  function set(next: machine.State): void {
    state = next
    const id = machine.selected(state)?.id ?? null
    if (id !== lastSelected) {
      lastSelected = id
      if (id) log.info(`position=${id}`)
    }
  }

  function step([next, effects]: machine.Step): void {
    set(next)
    for (const effect of effects) run(effect)
  }

  async function ensureApi(): Promise<Api> {
    if (!api) api = await deps.connect()
    return api
  }

  /** The chart on the page about to be drawn; registered once per key, drawn when the renderer asks. */
  function registerChart(now: number): void {
    const chart = pageChart(state, now)
    if (chart && !deps.images.has(chart.key)) deps.images.register(chart.key, () => drawChart(chart.chart))
  }

  async function poll(): Promise<void> {
    if (polling) return
    polling = true
    try {
      const data = await (await ensureApi()).get<PositionsResponse>(withDemo('/api/me/positions', demo))
      step(machine.onData(state, data, deps.now()))
    } catch (error: unknown) {
      if (state.error === null) log.warn(`positions failed: ${message(error)}`)
      set(machine.onDataError(state, message(error)))
    } finally {
      polling = false
    }
  }

  function schedulePoll(): void {
    if (pollTimerSet) return
    pollTimerSet = true
    deps.timer(() => {
      pollTimerSet = false
      void poll().finally(() => {
        deps.requestRender()
        schedulePoll()
      })
    }, state.error ? RETRY_MS : POLL_MS)
  }

  function interpretation(result: Interpretation): void {
    log.info(`interpretation=${result.kind}${result.heard ? ` heard="${result.heard}"` : ''}`)
    set(machine.onInterpretation(state, result, deps.now()))
    deps.requestRender()
  }

  function failInterpretation(error: unknown): void {
    interpretation({ kind: 'refused', heard: null, message: message(error) })
  }

  async function sendAudio(positionId: string): Promise<void> {
    const pcm = recorder.finish()
    set(machine.onHeard(state, null, deps.now()))
    deps.requestRender()
    if (pcm.length < MIN_PCM_BYTES) return interpretation({ kind: 'ask', heard: null, message: `${NOTHING_HEARD}. Tap to try again.` })
    log.info(`voice sent seconds=${(pcm.length / 32_000).toFixed(1)}`)
    try {
      const path = withDemo(`/api/me/voice?position=${encodeURIComponent(positionId)}`, demo)
      interpretation(await (await ensureApi()).upload<Interpretation>(path, pcmToWav(pcm), 'audio/wav'))
    } catch (error: unknown) {
      failInterpretation(error)
    }
  }

  /** DEMO has no microphone: it "hears" a scripted phrase and sends it as text to the same parser. */
  async function finishDemoListen(positionId: string, ticket: number): Promise<void> {
    if (ticket !== demoListen || state.mode.kind !== 'listen') return
    demoListen += 1
    const text = demoScript(machine.positionsOf(state).find((p) => p.id === positionId) ?? null, voiceAttempt)
    voiceAttempt += 1
    log.info(`demo heard "${text}"`)
    set(machine.onHeard(state, text, deps.now()))
    deps.requestRender()
    try {
      interpretation(await (await ensureApi()).post<Interpretation>(withDemo('/api/me/command', demo), { positionId, text }))
    } catch (error: unknown) {
      failInterpretation(error)
    }
  }

  function run(effect: machine.Effect): void {
    switch (effect.type) {
      case 'log':
        log.info(effect.message)
        return
      case 'listen': {
        log.info('listening')
        if (demo) {
          const ticket = demoListen
          deps.timer(() => void finishDemoListen(effect.positionId, ticket), DEMO_LISTEN_MS)
          return
        }
        void recorder.start().then((ok) => {
          if (ok || state.mode.kind !== 'listen') return
          set(machine.onVoiceError(state, 'The glasses microphone did not start.', deps.now()))
          deps.requestRender()
        })
        return
      }
      case 'stopListening':
        if (state.mode.kind !== 'listen') return
        if (demo) return void finishDemoListen(state.mode.positionId, demoListen)
        void sendAudio(state.mode.positionId)
        return
      case 'cancelListening':
        demoListen += 1
        recorder.cancel()
        return
      case 'plan':
        log.info(`plan requested ${effect.intent.kind} on ${effect.positionId} from ${effect.source}`)
        void ensureApi()
          .then((a) => a.post<Interpretation>(withDemo('/api/me/plan', demo), { positionId: effect.positionId, intent: effect.intent, source: effect.source }))
          .then(interpretation, failInterpretation)
        return
      case 'execute':
        log.info(`order confirmed on the lens${effect.via ? ` via=${effect.via}` : ''}`)
        void ensureApi()
          .then((a) => a.post<{ ok: true; result: ExecResult }>(withDemo('/api/me/orders', demo), { planId: effect.planId }))
          .then(
            (r) => {
              // An answer without a result (a 2xx whose body could not be read, seen under heavy
              // load) says nothing about the order: never claim it, never stay on Sending.
              const result = r && typeof r === 'object' ? r.result : undefined
              if (!result || typeof result !== 'object' || typeof result.kind !== 'string') {
                log.info('order=unknown (an answer without a result)')
                step(machine.onExecuted(state, { ok: false, message: machine.MAYBE_SENT, unknown: true }, deps.now()))
                return
              }
              const kept = result.kind === 'filled' ? (result.protection ?? []).map((p) => `${p.kind}:${p.stopPrice}:${p.quantity}:${p.ok ? 'kept' : 'LOST'}`).join(',') : ''
              log.info(`order=${result.kind}${kept ? ` protection=${kept}` : ''}`)
              step(machine.onExecuted(state, { ok: true, result }, deps.now()))
            },
            (error: unknown) => {
              log.info(`order=failed ${message(error)}`)
              // 0: the server did not answer the glasses; 504: Binance did not answer the server.
              const lost = error instanceof ApiError && error.status === 0
              const unknown = lost || (error instanceof ApiError && error.status === 504)
              step(machine.onExecuted(state, { ok: false, message: lost ? machine.MAYBE_SENT : message(error), unknown }, deps.now()))
            },
          )
          .catch((error: unknown) => {
            // Anything that throws while handling the answer: the order may have gone through.
            log.info(`order=unknown ${message(error)}`)
            step(machine.onExecuted(state, { ok: false, message: machine.MAYBE_SENT, unknown: true }, deps.now()))
          })
          .finally(deps.requestRender)
        return
      case 'cancelPlan':
        log.info(`plan cancelled (${effect.reason})`)
        void ensureApi()
          .then((a) => a.post(withDemo('/api/me/plans/cancel', demo), { planId: effect.planId, reason: effect.reason }))
          .catch((error: unknown) => log.info(`cancel not logged: ${message(error)}`))
        return
      case 'refresh':
        void poll().finally(deps.requestRender)
        return
      case 'corner':
        void ensureApi()
          .then((a) => a.put(withDemo('/api/me/settings', demo), { corner: effect.corner }))
          .then(() => poll())
          .catch((error: unknown) => log.warn(`corner not saved: ${message(error)}`))
          .finally(deps.requestRender)
        return
      case 'celebrate':
        for (let i = 1; i <= 3; i += 1) deps.timer(deps.requestRender, i * FRAME_MS)
        return
    }
  }

  // Start: register, open a fresh trading session, and wait briefly for the first data.
  try {
    await (await ensureApi()).post(withDemo('/api/me/session', demo), {})
  } catch (error: unknown) {
    set(machine.onDataError(state, message(error)))
    log.warn(`no session at start: ${message(error)}`)
  }
  await Promise.race([poll(), new Promise<void>((resolve) => deps.timer(resolve, FIRST_DATA_MS))])
  schedulePoll()

  return {
    state: () => state,
    screen: (now) => {
      registerChart(now)
      return buildScreen(state, now, voiceAttempt)
    },
    onGesture(gesture: Gesture, now: number) {
      step(machine.onGesture(state, gesture, now))
    },
    onTick(now: number) {
      step(machine.onTick(state, now))
    },
  }
}
