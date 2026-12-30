import { Bm25 } from './core/bm25.ts'
import { indexText } from './core/chunk.ts'
import { VectorIndex } from './core/vector.ts'
import type { Chunk, Trace } from './core/types.ts'

export interface ArticleMeta { id: string; title: string; url: string; project: string }
export interface MapPoint { x: number; y: number }
export interface Corpus { articles: Map<string, ArticleMeta>; chunks: Chunk[]; map: MapPoint[]; bm25: Bm25; vectors: VectorIndex; sample: string }

const url = (f: string) => new URL(`data/${f}`, document.baseURI).href
async function get(f: string): Promise<Response> {
  const r = await fetch(url(f))
  if (!r.ok) throw new Error(`Could not load ${f} (HTTP ${r.status})`)
  return r
}

type Row = [number, number, number, string, number, number]
export interface CorpusFile { dim: number; sample: string; articles: ArticleMeta[]; chunks: Row[] }

export const toChunks = (f: CorpusFile): Chunk[] => f.chunks.map(([a, start, end, text], id) => ({ id, article: f.articles[a].id, title: f.articles[a].title, start, end, text }))

export async function loadCorpus(): Promise<Corpus> {
  const [file, bin] = await Promise.all([get('corpus.json').then((r) => r.json() as Promise<CorpusFile>), get('vectors.bin').then((r) => r.arrayBuffer())])
  const chunks = toChunks(file)
  return {
    chunks, sample: file.sample,
    articles: new Map(file.articles.map((a) => [a.id, a])),
    map: file.chunks.map((c) => ({ x: c[4], y: c[5] })),
    bm25: new Bm25(chunks.map(indexText)),
    vectors: new VectorIndex(new Int8Array(bin), file.dim),
  }
}

export interface Example extends Trace { relevant: number[] | null }
export const loadExamples = () => get('examples.json').then((r) => r.json() as Promise<Example[]>)

export type Metric = 'hit1' | 'hit5' | 'mrr' | 'ndcg' | 'recall20'
export interface Results {
  settings: { embedder: string; reranker: string; chunking: { maxWords: number; overlapSentences: number }; depth: { retrieve: number; rerank: number; prompt: number }; tuneQuestions: { own: number; squad: number } }
  tuning: { set: string; group: string; label: string; chunks: number; keyword: number; vector: number; hybrid: number }[]
  test: Record<'own' | 'squad', { questions: number; chunks: number; pipelines: Record<string, Record<Metric, { mean: number; low: number; high: number }>>; byKind?: Record<string, Record<string, number>>; gain: { from: string; to: string; mrr: number; low: number; high: number }[] }>
  int8Overlap: number
  /** Median cosine between random passages of different articles. */
  randomCosine: number
  refusal: { threshold: number; keptAnswerable: number; refusedUnanswerable: number; answerable: number; unanswerable: number; scores: { answerable: number[]; unanswerable: number[] } }
}
export const loadResults = () => get('results.json').then((r) => r.json() as Promise<Results>)
