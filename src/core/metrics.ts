import type { Chunk, Question } from './types.ts'

/** A chunk is relevant if it contains one of the human-marked answers, at the place it was marked. */
export function relevantChunks(q: Question, chunks: Chunk[]): Set<number> {
  const out = new Set<number>()
  for (const c of chunks) {
    if (q.answers.some((a) => a.article === c.article && a.start >= c.start && a.end <= c.end)) out.add(c.id)
  }
  return out
}

/** Did at least one relevant passage make the top k? */
export const hitAt = (ranked: number[], relevant: Set<number>, k: number) => (ranked.slice(0, k).some((id) => relevant.has(id)) ? 1 : 0)

/** 1 / position of the first relevant passage within the top k, or 0. */
export function reciprocalRank(ranked: number[], relevant: Set<number>, k = 10): number {
  const i = ranked.slice(0, k).findIndex((id) => relevant.has(id))
  return i < 0 ? 0 : 1 / (i + 1)
}

/** Share of all relevant passages found in the top k. */
export const recallAt = (ranked: number[], relevant: Set<number>, k: number) =>
  relevant.size === 0 ? 0 : ranked.slice(0, k).filter((id) => relevant.has(id)).length / relevant.size

/** Share of the top k that is relevant. */
export const precisionAt = (ranked: number[], relevant: Set<number>, k: number) => ranked.slice(0, k).filter((id) => relevant.has(id)).length / k

/** Discounted gain divided by the gain of a perfect ordering, so 1 means "could not be better". */
export function ndcgAt(ranked: number[], relevant: Set<number>, k: number): number {
  let dcg = 0
  let ideal = 0
  ranked.slice(0, k).forEach((id, i) => { if (relevant.has(id)) dcg += 1 / Math.log2(i + 2) })
  for (let i = 0; i < Math.min(k, relevant.size); i++) ideal += 1 / Math.log2(i + 2)
  return ideal === 0 ? 0 : dcg / ideal
}

export const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0)

/** Small seeded generator (mulberry32), so every run samples the same questions. */
export function rng(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** 95% bootstrap interval of a mean: resample the questions many times and see how far the mean moves. */
export function bootstrap(xs: number[], rounds = 2000, seed = 7): [number, number] {
  const next = rng(seed)
  const means = Array.from({ length: rounds }, () => {
    let s = 0
    for (let i = 0; i < xs.length; i++) s += xs[Math.floor(next() * xs.length)]
    return s / xs.length
  }).sort((a, b) => a - b)
  return [means[Math.floor(rounds * 0.025)], means[Math.floor(rounds * 0.975)]]
}
