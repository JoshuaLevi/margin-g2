// npm run smoke:openrouter: a one-word chat call, then a one-second tone through the same model
// the server uses for voice (it passes the level gate, so the model must take the audio), and a
// silent WAV that must come back as "Didn't catch that" without a model call.
import { existsSync } from 'node:fs'
import { pcmToWav } from '@headsup/core/audio/wav'
import { createOpenRouter, FAST_MODEL } from '@headsup/server/openrouter'
import { APP_NAME } from '../shared/brand'

if (existsSync('.env')) process.loadEnvFile('.env')
const key = process.env.OPENROUTER_API_KEY?.trim()

async function main(): Promise<void> {
  if (!key) throw new Error('OPENROUTER_API_KEY is not set (SETUP.md, step 4)')
  const ai = createOpenRouter(key, undefined, APP_NAME)
  const chat = await ai.chat([{ role: 'user', content: 'Reply with the single word: ready' }], { maxTokens: 5 })
  if (!chat.ok) throw new Error(chat.message)
  console.log(`ok   chat with ${FAST_MODEL}: "${chat.text}"`)
  const tone = new Uint8Array(32_000)
  const view = new DataView(tone.buffer)
  for (let i = 0; i < 16_000; i += 1) view.setInt16(i * 2, Math.round(8000 * Math.sin((2 * Math.PI * 220 * i) / 16_000)), true)
  const heard = await ai.transcribe(pcmToWav(tone))
  // A tone holds no words: an empty transcript ("nothing heard") is the right answer.
  if (!heard.ok && !heard.nothingHeard) throw new Error(`audio: ${heard.message}`)
  console.log(`ok   audio accepted by ${FAST_MODEL} (tone -> ${heard.ok ? `"${heard.text}"` : 'nothing heard'})`)
  const silent = await ai.transcribe(pcmToWav(new Uint8Array(32_000)))
  if (silent.ok || !silent.nothingHeard) throw new Error('silence was not caught by the level gate')
  console.log(`ok   silence -> "${silent.message}" without a model call`)
}

main().catch((error: unknown) => {
  console.error(`FAIL ${error instanceof Error ? error.message : String(error)}`)
  process.exitCode = 1
})
