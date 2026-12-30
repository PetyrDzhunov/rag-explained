import Anthropic from '@anthropic-ai/sdk'
import { SYSTEM_PROMPT } from './core/prompt.ts'

/** The cheapest current Claude model. Answering from four short passages does not need a bigger one. */
export const ANSWER_MODEL = 'claude-haiku-5-5'

/**
 * Streams a written answer using the visitor's own key. The key lives in this call only:
 * it is never saved, logged, or sent anywhere but api.anthropic.com. That is also why the SDK's
 * browser guard is switched off here: the key at risk belongs to the person typing it.
 */
export async function writeAnswer(apiKey: string, prompt: string, onText: (soFar: string) => void): Promise<string> {
  const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true })
  let text = ''
  try {
    const stream = client.messages.stream({
      model: ANSWER_MODEL, max_tokens: 4000, output_config: { effort: 'low' },
      system: SYSTEM_PROMPT, messages: [{ role: 'user', content: prompt }],
    })
    stream.on('text', (delta) => { text += delta; onText(text) })
    const message = await stream.finalMessage()
    if (message.stop_reason === 'refusal') throw new Error('Claude declined to answer this question.')
    return text
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) throw new Error('That key was not accepted. Check that you copied all of it.')
    if (e instanceof Anthropic.RateLimitError) throw new Error('Your account is sending too many requests. Wait a minute and try again.')
    if (e instanceof Anthropic.APIConnectionError) throw new Error('Could not reach the Claude API. Check your connection.')
    throw e
  }
}
