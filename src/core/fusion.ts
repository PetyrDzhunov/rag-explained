import type { Hit } from './types.ts'

/**
 * Reciprocal rank fusion. BM25 scores and cosines live on different scales, so adding them is
 * meaningless. RRF ignores the scores and adds 1 / (k + rank) from each list instead.
 */
export function rrf(lists: Hit[][], k = 60): Hit[] {
  const scores = new Map<number, number>()
  for (const list of lists) list.forEach((h, i) => scores.set(h.id, (scores.get(h.id) ?? 0) + 1 / (k + i + 1)))
  return [...scores].map(([id, score]) => ({ id, score })).sort((a, b) => b.score - a.score || a.id - b.id)
}
