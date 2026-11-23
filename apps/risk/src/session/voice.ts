// Collects PCM from the glasses microphone between start and finish. The G2 sends 16 kHz,
// 16-bit mono; the controller wraps it as WAV for the server (packages/core audio/wav).
import { concatBytes } from '@headsup/core/audio/wav'
import type { MicPort } from '@headsup/core/glasses/mic'

/** Under a quarter second of audio is a slip of the finger, not a command. */
export const MIN_PCM_BYTES = 8_000

export interface Recorder {
  start(): Promise<boolean>
  /** Stops the microphone and returns everything heard since start. */
  finish(): Uint8Array
  cancel(): void
  active(): boolean
}

export function createRecorder(mic: MicPort): Recorder {
  let chunks: Uint8Array[] = []
  let unsubscribe: (() => void) | null = null

  const stop = (): void => {
    unsubscribe?.()
    unsubscribe = null
    void mic.stop().catch(() => undefined)
  }

  return {
    async start() {
      if (unsubscribe) stop()
      chunks = []
      unsubscribe = mic.onPcm((pcm) => chunks.push(pcm))
      const ok = await mic.start().catch(() => false)
      if (!ok) stop()
      return ok
    },
    finish() {
      const pcm = concatBytes(chunks)
      chunks = []
      stop()
      return pcm
    },
    cancel() {
      chunks = []
      if (unsubscribe) stop()
    },
    active: () => unsubscribe !== null,
  }
}
