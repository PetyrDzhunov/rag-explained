import type { Bm25 } from './bm25.ts'
import { indexText, sentences } from './chunk.ts'
import { rrf } from './fusion.ts'
import type { Embedder, Reranker } from './models.ts'
import type { Chunk, Hit, Trace } from './types.ts'
import type { VectorIndex } from './vector.ts'

/** How many passages each stage hands to the next. */
export const DEPTH = { retrieve: 50, rerank: 20, prompt: 4 }

export interface Engine { chunks: Chunk[]; bm25: Bm25; vectors: VectorIndex; embedder: Embedder; reranker: Reranker }

export async function rerank(question: string, shortlist: Hit[], chunks: Chunk[], reranker: Reranker): Promise<Hit[]> {
  const scores = await reranker(question, shortlist.map((h) => indexText(chunks[h.id])))
  return shortlist.map((h, i) => ({ id: h.id, score: scores[i] })).sort((a, b) => b.score - a.score || a.id - b.id)
}

/** The whole retrieval side of RAG. The page and the evaluation both call this function. */
export async function retrieve(question: string, e: Engine, onStage?: (partial: Partial<Trace>) => void): Promise<Trace> {
  const t0 = performance.now()
  const keyword = e.bm25.search(question, DEPTH.retrieve)
  onStage?.({ keyword })
  const t1 = performance.now()
  const q = await e.embedder.query(question)
  const t2 = performance.now()
  const vector = e.vectors.search(q, DEPTH.retrieve)
  const fused = rrf([keyword, vector]).slice(0, DEPTH.retrieve)
  onStage?.({ keyword, vector, fused })
  const t3 = performance.now()
  const reranked = await rerank(question, fused.slice(0, DEPTH.rerank), e.chunks, e.reranker)
  const t4 = performance.now()
  return { question, keyword, vector, fused, reranked, ms: { embed: t2 - t1, search: t1 - t0 + (t3 - t2), rerank: t4 - t3 } }
}

/** Free, model-free "generation": quote the single sentence that answers best. It cannot make anything up. */
export async function bestSentence(question: string, top: Hit[], e: Pick<Engine, 'chunks' | 'reranker'>): Promise<Trace['best']> {
  const options = top.flatMap(({ id }) => sentences(e.chunks[id].text).map((s) => ({ id, start: s.start, end: s.end })))
  if (!options.length) return undefined
  const scores = await e.reranker(question, options.map((o) => e.chunks[o.id].text.slice(o.start, o.end)))
  const i = scores.indexOf(Math.max(...scores))
  return { ...options[i], score: scores[i] }
}
