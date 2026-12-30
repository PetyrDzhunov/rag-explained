import { useState } from 'react'
import type { FormEvent } from 'react'

export function ClaudeAnswer({ prompt }: { prompt: string }) {
  const [key, setKey] = useState('')
  const [answer, setAnswer] = useState('')
  const [state, setState] = useState<'idle' | 'busy' | 'error'>('idle')
  const [error, setError] = useState('')
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!key.trim()) return
    setState('busy'); setAnswer(''); setError('')
    try {
      const { writeAnswer } = await import('../claude.ts')
      setAnswer(await writeAnswer(key.trim(), prompt, setAnswer))
      setState('idle')
    } catch (err) { setError(err instanceof Error ? err.message : String(err)); setState('error') }
  }
  return (
    <details>
      <summary>Have Claude write the answer (optional, uses your own key)</summary>
      <form className="claude" onSubmit={submit}>
        <label htmlFor="key">Claude API key</label>
        <div className="ask-row">
          <input id="key" type="password" value={key} onChange={(e) => setKey(e.target.value)} autoComplete="off" spellCheck={false} placeholder="sk-ant-…" />
          <button type="submit" disabled={state === 'busy' || !key.trim()}>{state === 'busy' ? 'Writing…' : 'Write answer'}</button>
        </div>
        <p className="muted">The key goes straight from your browser to the Claude API and is forgotten when you close the page. An answer from Claude Haiku 5.5 costs well under a cent.</p>
      </form>
      {answer && <p className="written">{answer}</p>}
      {state === 'error' && <p className="error" role="alert">{error}</p>}
    </details>
  )
}
