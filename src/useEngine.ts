import { useCallback, useEffect, useRef, useState } from 'react'
import type { Trace } from './core/types.ts'
import type { FromWorker, ToWorker } from './worker.ts'

export type Status =
  | { state: 'saved' }
  | { state: 'loading'; loaded: number; total: number }
  | { state: 'searching' }
  | { state: 'done' }
  | { state: 'failed'; message: string }

/** Runs questions in a worker, so the page never freezes while the models work. */
export function useEngine(onTrace: (t: Trace, finished: boolean) => void) {
  const [status, setStatus] = useState<Status>({ state: 'saved' })
  const worker = useRef<Worker | null>(null)
  const run = useRef(0)
  /** Is someone waiting for an answer? False after a saved example was opened. */
  const waiting = useRef(false)
  const partial = useRef<Trace | null>(null)
  const callback = useRef(onTrace)
  useEffect(() => { callback.current = onTrace })
  useEffect(() => () => worker.current?.terminate(), [])

  const ask = useCallback((question: string) => {
    waiting.current = true
    if (!worker.current) {
      worker.current = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
      worker.current.onerror = () => { worker.current?.terminate(); worker.current = null; setStatus({ state: 'failed', message: 'the search engine could not start in this browser.' }) }
      worker.current.onmessage = ({ data: m }: MessageEvent<FromWorker>) => {
        if (m.type === 'progress') setStatus((s) => (s.state === 'loading' ? { state: 'loading', loaded: m.loaded, total: m.total } : s))
        else if (m.type === 'ready') setStatus((s) => (s.state === 'loading' ? { state: waiting.current ? 'searching' : 'saved' } : s))
        else if (m.type === 'error' && m.loading) {
          // The model runtime remembers a failed start, so only a new worker can try again.
          console.error(m.message)
          worker.current?.terminate(); worker.current = null
          setStatus(waiting.current ? { state: 'failed', message: 'the models could not be downloaded.' } : { state: 'saved' })
        } else if (m.run !== run.current) return
        else if (m.type === 'stage' && partial.current) { partial.current = { ...partial.current, ...m.partial }; callback.current(partial.current, false) }
        else if (m.type === 'done') { waiting.current = false; callback.current(m.trace, true); setStatus({ state: 'done' }) }
        else if (m.type === 'error') setStatus({ state: 'failed', message: m.message })
      }
      setStatus({ state: 'loading', loaded: 0, total: 0 })
    } else setStatus((s) => (s.state === 'loading' ? s : { state: 'searching' }))
    partial.current = { question, keyword: [], vector: [], fused: [], reranked: [], ms: { embed: 0, search: 0, rerank: 0 } }
    worker.current.postMessage({ type: 'ask', run: ++run.current, question, base: document.baseURI } satisfies ToWorker)
  }, [])

  /** Ignore whatever is still running, for example because a saved example was opened. */
  const cancel = useCallback(() => { run.current++; waiting.current = false; setStatus((s) => (s.state === 'loading' ? s : { state: 'saved' })) }, [])
  return { status, ask, cancel }
}
