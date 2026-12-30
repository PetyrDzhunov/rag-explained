/// <reference lib="webworker" />
import { Bm25 } from './core/bm25.ts'
import { indexText } from './core/chunk.ts'
import { EMBEDDERS, SHIPPED_EMBEDDER } from './core/models-info.ts'
import { loadEmbedder, loadReranker } from './core/models.ts'
import type { Progress } from './core/models.ts'
import { DEPTH } from './core/settings.ts'
import { bestSentence, retrieve } from './core/pipeline.ts'
import type { Engine } from './core/pipeline.ts'
import type { Trace } from './core/types.ts'
import { VectorIndex } from './core/vector.ts'
import { toChunks } from './data.ts'
import type { CorpusFile } from './data.ts'

export type ToWorker = { type: 'ask'; run: number; question: string; base: string }
export type FromWorker =
  | { type: 'progress'; loaded: number; total: number }
  | { type: 'ready' }
  | { type: 'stage'; run: number; partial: Partial<Trace> }
  | { type: 'done'; run: number; trace: Trace }
  | { type: 'error'; run: number; loading: boolean; message: string }

const send = (m: FromWorker) => (self as unknown as DedicatedWorkerGlobalScope).postMessage(m)
let engine: Promise<Engine> | undefined

async function start(base: string): Promise<Engine> {
  const files = new Map<string, Progress>()
  const track = (group: string) => (p: Progress) => {
    files.set(`${group}/${p.file}`, p)
    let loaded = 0, total = 0
    for (const f of files.values()) { loaded += f.loaded; total += f.total }
    send({ type: 'progress', loaded, total })
  }
  const get = async (f: string) => { const r = await fetch(new URL(`data/${f}`, base)); if (!r.ok) throw new Error(`HTTP ${r.status} for ${f}`); return r }
  const [file, bin, embedder, reranker] = await Promise.all([
    get('corpus.json').then((r) => r.json() as Promise<CorpusFile>),
    get('vectors.bin').then((r) => r.arrayBuffer()),
    loadEmbedder(EMBEDDERS[SHIPPED_EMBEDDER], track('embedder')),
    loadReranker(track('reranker')),
  ])
  const chunks = toChunks(file)
  send({ type: 'ready' })
  return { chunks, bm25: new Bm25(chunks.map(indexText)), vectors: new VectorIndex(new Int8Array(bin), file.dim), embedder, reranker }
}

let latest = 0
self.onmessage = async ({ data }: MessageEvent<ToWorker>) => {
  const { run, question, base } = data
  latest = run
  let loading = true
  try {
    engine ??= start(base)
    const e = await engine
    loading = false
    if (run !== latest) return
    const trace = await retrieve(question, e, (partial) => send({ type: 'stage', run, partial }))
    if (run !== latest) return
    trace.best = await bestSentence(question, trace.reranked.slice(0, DEPTH.prompt), e)
    send({ type: 'done', run, trace })
  } catch (error) {
    send({ type: 'error', run, loading, message: error instanceof Error ? error.message : String(error) })
  }
}
