/** A source article: paragraphs joined by blank lines. */
export interface Article { id: string; title: string; text: string }

/** Character range [start, end) inside an article's text. */
export interface Span { start: number; end: number }

/** A place in an article that answers a question. */
export interface Answer extends Span { article: string; text: string }

/** A labelled question. `kind` is only set for our own question set. */
export interface Question { id: string; text: string; kind?: 'keyword' | 'paraphrase' | 'concept'; answers: Answer[] }

/** A retrievable passage. Offsets point back into the article, so relevance can be computed for any chunking. */
export interface Chunk { id: number; article: string; title: string; text: string; start: number; end: number }

/** One entry in a ranked list. `id` is the chunk id. Lists are ordered best first. */
export interface Hit { id: number; score: number }

/** Everything that happened to one question on its way through the pipeline. */
export interface Trace {
  question: string
  keyword: Hit[]
  vector: Hit[]
  fused: Hit[]
  reranked: Hit[]
  /** The sentence in the top passages that the cross-encoder scores highest. */
  best?: { id: number; start: number; end: number; score: number }
  ms: { embed: number; search: number; rerank: number }
}
