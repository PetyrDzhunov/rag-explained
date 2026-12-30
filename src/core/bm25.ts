import type { Hit } from './types.ts'
import { terms } from './tokenize.ts'

export interface TermScore { term: string; tf: number; df: number; idf: number; score: number }

/**
 * Okapi BM25 over an inverted index.
 *
 *   score = Σ idf(t) · tf·(k1+1) / (tf + k1·(1 − b + b·len/avgLen))
 *
 * Rare terms count more (idf), repeats count less and less (k1), long passages are penalised (b).
 */
export class Bm25 {
  readonly k1: number
  readonly b: number
  private postings = new Map<string, Map<number, number>>()
  private lengths: number[] = []
  private avgLength = 0

  constructor(texts: string[], k1 = 1.2, b = 0.75) {
    this.k1 = k1
    this.b = b
    texts.forEach((text, id) => {
      const ts = terms(text)
      this.lengths.push(ts.length)
      for (const t of ts) {
        let p = this.postings.get(t)
        if (!p) this.postings.set(t, (p = new Map()))
        p.set(id, (p.get(id) ?? 0) + 1)
      }
    })
    this.avgLength = this.lengths.reduce((a, n) => a + n, 0) / Math.max(1, this.lengths.length)
  }

  idf(term: string): number {
    const df = this.postings.get(term)?.size ?? 0
    return Math.log(1 + (this.lengths.length - df + 0.5) / (df + 0.5))
  }

  private weight(term: string, tf: number, id: number): number {
    const norm = this.k1 * (1 - this.b + (this.b * this.lengths[id]) / this.avgLength)
    return (this.idf(term) * tf * (this.k1 + 1)) / (tf + norm)
  }

  search(query: string, k: number): Hit[] {
    const scores = new Map<number, number>()
    for (const t of new Set(terms(query))) {
      for (const [id, tf] of this.postings.get(t) ?? []) scores.set(id, (scores.get(id) ?? 0) + this.weight(t, tf, id))
    }
    return [...scores].map(([id, score]) => ({ id, score })).sort((a, b) => b.score - a.score || a.id - b.id).slice(0, k)
  }

  /** Why did this passage get its score? One row per query term. */
  explain(query: string, id: number): TermScore[] {
    return [...new Set(terms(query))].map((term) => {
      const p = this.postings.get(term)
      const tf = p?.get(id) ?? 0
      return { term, tf, df: p?.size ?? 0, idf: this.idf(term), score: tf ? this.weight(term, tf, id) : 0 }
    }).sort((a, b) => b.score - a.score || b.idf - a.idf)
  }
}
