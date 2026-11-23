// OpenRouter for Margin: the transcript of one spoken command, and the AI fallback parser.
// Every request carries provider.data_collection = "deny", so OpenRouter only routes to providers
// that do not store or train on the audio or the words (openrouter.ai/docs, provider routing).
import { createOpenRouter, type Fetcher, type OpenRouter, type RequestFields } from '@headsup/server/openrouter'
import { APP_NAME } from '../shared/brand'

export const PRIVATE_FIELDS: RequestFields = { provider: { data_collection: 'deny' } }

export function createMarginAi(key: string, fetcher?: Fetcher): OpenRouter {
  return createOpenRouter(key, fetcher, APP_NAME, { extra: PRIVATE_FIELDS })
}
