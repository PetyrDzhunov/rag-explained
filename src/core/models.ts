import { AutoModelForSequenceClassification, AutoTokenizer, pipeline } from '@huggingface/transformers'
import type { FeatureExtractionPipeline } from '@huggingface/transformers'
import { RERANKER } from './models-info.ts'
import type { EmbeddingModel } from './models-info.ts'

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
