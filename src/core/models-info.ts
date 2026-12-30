/** Model facts and helpers that the page needs without loading the model runtime. */
export interface EmbeddingModel { id: string; queryPrefix: string; pooling: 'mean' | 'cls' }

/** `queryPrefix` is part of how the model was trained: questions get it, passages do not. */
export const EMBEDDERS = {
  bge: { id: 'Xenova/bge-small-en-v1.5', queryPrefix: 'Represent this sentence for searching relevant passages: ', pooling: 'cls' },
  minilm: { id: 'Xenova/all-MiniLM-L6-v2', queryPrefix: '', pooling: 'mean' },
} as const satisfies Record<string, EmbeddingModel>

/** The embedding model the page uses. Chosen on the tuning questions, see `npm run eval`. */
export const SHIPPED_EMBEDDER: keyof typeof EMBEDDERS = 'bge'

export const RERANKER = 'Xenova/ms-marco-MiniLM-L-6-v2'

/** Turns the re-ranker's log-odds into a number between 0 and 1. */
export const sigmoid = (x: number) => 1 / (1 + Math.exp(-x))
