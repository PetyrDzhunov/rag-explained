import { AutoModelForSequenceClassification, AutoTokenizer, pipeline } from '@huggingface/transformers'
import type { FeatureExtractionPipeline } from '@huggingface/transformers'

export interface EmbeddingModel { id: string; queryPrefix: string; pooling: 'mean' | 'cls' }

/** `queryPrefix` is part of how the model was trained: questions get it, passages do not. */
export const EMBEDDERS = {
  bge: { id: 'Xenova/bge-small-en-v1.5', queryPrefix: 'Represent this sentence for searching relevant passages: ', pooling: 'cls' },
  minilm: { id: 'Xenova/all-MiniLM-L6-v2', queryPrefix: '', pooling: 'mean' },
} as const satisfies Record<string, EmbeddingModel>

/** The embedding model the page uses. Chosen on the tuning questions, see `npm run eval`. */
export const SHIPPED_EMBEDDER: keyof typeof EMBEDDERS = 'bge'

export const RERANKER = 'Xenova/ms-marco-MiniLM-L-6-v2'

export interface Progress { file: string; loaded: number; total: number }
type OnProgress = (p: Progress) => void

const report = (cb?: OnProgress) => (e: { status: string; file?: string; loaded?: number; total?: number }) => {
  if (cb && e.status === 'progress' && e.file) cb({ file: e.file, loaded: e.loaded ?? 0, total: e.total ?? 0 })
}

export interface Embedder { query(text: string): Promise<Float32Array>; passages(texts: string[]): Promise<Float32Array[]> }

export async function loadEmbedder(model: EmbeddingModel, onProgress?: OnProgress): Promise<Embedder> {
  const extract = (await pipeline('feature-extraction', model.id, { dtype: 'q8', progress_callback: report(onProgress) })) as FeatureExtractionPipeline
  const run = async (texts: string[]) => {
    const out = await extract(texts, { pooling: model.pooling, normalize: true })
    const dim = out.dims[1]
    const data = out.data as Float32Array
    return texts.map((_, i) => data.slice(i * dim, (i + 1) * dim))
  }
  return { query: async (t) => (await run([model.queryPrefix + t]))[0], passages: run }
}

/** Scores question and passage pairs. Higher is better; the raw number is a log-odds, so 0 means "50/50". */
export type Reranker = (question: string, passages: string[]) => Promise<number[]>

export async function loadReranker(onProgress?: OnProgress): Promise<Reranker> {
  const options = { dtype: 'q8' as const, progress_callback: report(onProgress) }
  const [tokenizer, model] = await Promise.all([
    AutoTokenizer.from_pretrained(RERANKER, options),
    AutoModelForSequenceClassification.from_pretrained(RERANKER, options),
  ])
  return async (question, passages) => {
    const scores: number[] = []
    for (let i = 0; i < passages.length; i += 8) {
      const batch = passages.slice(i, i + 8)
      const inputs = tokenizer(batch.map(() => question), { text_pair: batch, padding: true, truncation: true, max_length: 512 })
      const { logits } = await model(inputs)
      scores.push(...(logits.data as Float32Array))
    }
    return scores
  }
}

export const sigmoid = (x: number) => 1 / (1 + Math.exp(-x))
