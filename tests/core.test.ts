import { describe, expect, it } from 'vitest'
import { Bm25 } from '../src/core/bm25.ts'
import { chunkArticle, sentences } from '../src/core/chunk.ts'
import { rrf } from '../src/core/fusion.ts'
import { bootstrap, hitAt, ndcgAt, precisionAt, recallAt, reciprocalRank, relevantChunks } from '../src/core/metrics.ts'
import { stem, terms } from '../src/core/tokenize.ts'
import { VectorIndex, cosine } from '../src/core/vector.ts'

describe('tokenize', () => {
  it('drops stop words, folds case, accents and plurals', () => {
    expect(terms('What are the Steam Engines of Curaçao?')).toEqual(['steam', 'engine', 'curacao'])
  })
  it.each([['cities', 'city'], ['boxes', 'box'], ['class', 'class'], ['virus', 'virus'], ['gas', 'gas'], ['engines', 'engine'], ['gpus', 'gpu'], ['caches', 'cache'], ['matches', 'match']])('stems %s to %s', (a, b) => expect(stem(a)).toBe(b))
})

describe('chunk', () => {
  const text = 'Dr. Smith met J. Doe in 1900. They spoke! Was it long? No.\n\nSecond paragraph here. It ends.'
  const article = { id: 'a', title: 'A', text }
  it('splits sentences without breaking on initials or titles', () => {
    expect(sentences(text).map((s) => text.slice(s.start, s.end))).toEqual(['Dr. Smith met J. Doe in 1900.', 'They spoke!', 'Was it long?', 'No.', 'Second paragraph here.', 'It ends.'])
  })
  it.each(['Tree of Thoughts (Yao et al. 2023) extends CoT.', 'Held between 4:00 and 6:00 p.m. Eastern Time.', 'A book on Danish history by J.I. Pontanus.'])('keeps "%s" whole', (s) => expect(sentences(s)).toHaveLength(1))
  it('keeps offsets that point back at the article', () => {
    for (const c of chunkArticle(article, { maxWords: 6, overlapSentences: 1 })) expect(text.slice(c.start, c.end)).toBe(c.text)
  })
  it('never crosses a paragraph and covers every sentence', () => {
    const chunks = chunkArticle(article, { maxWords: 6, overlapSentences: 1 })
    expect(chunks.every((c) => !c.text.includes('\n'))).toBe(true)
    for (const s of sentences(text)) expect(chunks.some((c) => c.start <= s.start && c.end >= s.end)).toBe(true)
  })
  it('repeats a sentence when overlap is on, and terminates when overlap exceeds the chunk', () => {
    const a = { id: 'x', title: 'X', text: 'One two. Three four. Five six. Seven eight.' }
    expect(chunkArticle(a, { maxWords: 4, overlapSentences: 1 }).map((c) => c.text)).toEqual(['One two. Three four.', 'Three four. Five six.', 'Five six. Seven eight.'])
    expect(chunkArticle(a, { maxWords: 4, overlapSentences: 9 }).length).toBe(3)
    expect(chunkArticle(a, { maxWords: 4, overlapSentences: 0 }).length).toBe(2)
  })
})

describe('bm25', () => {
  const bm = new Bm25(['the cat sat', 'the dog sat on the cat cat', 'a rare zebra', 'dog dog dog'])
  it('puts the passage holding the rare term first', () => expect(bm.search('rare zebra dog', 4)[0].id).toBe(2))
  it('explanation adds up to the score', () => {
    const [top] = bm.search('cat dog', 1)
    expect(bm.explain('cat dog', top.id).reduce((s, t) => s + t.score, 0)).toBeCloseTo(top.score, 10)
  })
  it('returns nothing for unknown words', () => expect(bm.search('quasar', 5)).toEqual([]))
  it('matches a hand-computed score with repeats and unequal lengths', () => {
    // N = 2, lengths 4 and 2, average 3. "cat" has df = 1, tf = 2 in the first passage.
    const idf = Math.log(1 + 1.5 / 1.5)
    const norm = 1.2 * (1 - 0.75 + (0.75 * 4) / 3)
    expect(new Bm25(['cat cat dog fish', 'dog bird']).search('cat', 1)[0].score).toBeCloseTo((idf * 2 * 2.2) / (2 + norm), 10)
  })
  it('gives a lone word its idf', () => {
    // one doc of length 1, N=1, df=1, tf=1: idf = ln(1 + 0.5/1.5); length norm = 1 => weight = idf
    expect(new Bm25(['cat']).search('cat', 1)[0].score).toBeCloseTo(Math.log(4 / 3), 10)
  })
})

describe('vector', () => {
  const vs = [[1, 0, 0], [0.6, 0.8, 0], [0, 0, 1]]
  it('orders by cosine and survives int8 rounding', () => {
    const hits = VectorIndex.fromFloats(vs).search([0.8, 0.6, 0], 3)
    expect(hits.map((h) => h.id)).toEqual([1, 0, 2])
    expect(hits[0].score).toBeCloseTo(cosine([0.8, 0.6, 0], vs[1]), 2)
  })
  it('rejects a query of the wrong size', () => expect(() => VectorIndex.fromFloats(vs).search([1], 1)).toThrow(/dimensions/))
})

describe('fusion', () => {
  it('rewards passages found by both lists', () => {
    const out = rrf([[{ id: 1, score: 9 }, { id: 2, score: 8 }], [{ id: 3, score: 0.9 }, { id: 2, score: 0.8 }]])
    expect(out[0]).toEqual({ id: 2, score: 2 / 62 })
  })
})

describe('metrics', () => {
  const rel = new Set([5, 7])
  const ranked = [1, 5, 2, 7]
  it('matches hand-computed values', () => {
    expect(hitAt(ranked, rel, 1)).toBe(0)
    expect(hitAt(ranked, rel, 2)).toBe(1)
    expect(reciprocalRank(ranked, rel)).toBe(0.5)
    expect(recallAt(ranked, rel, 3)).toBe(0.5)
    expect(precisionAt(ranked, rel, 4)).toBe(0.5)
    expect(ndcgAt(ranked, rel, 4)).toBeCloseTo((1 / Math.log2(3) + 1 / Math.log2(5)) / (1 + 1 / Math.log2(3)), 10)
    expect(ndcgAt([5, 7], rel, 10)).toBe(1)
  })
  it('counts a chunk as relevant only where the answer was marked', () => {
    const chunk = (id: number, start: number, end: number, article = 'a') => ({ id, article, title: '', text: '', start, end })
    const q = { id: 'q', text: '', answers: [{ article: 'a', start: 10, end: 20, text: '' }] }
    expect([...relevantChunks(q, [chunk(0, 0, 15), chunk(1, 10, 20), chunk(2, 0, 50), chunk(3, 0, 50, 'b')])]).toEqual([1, 2])
  })
  it('bootstrap interval brackets the mean and is reproducible', () => {
    const xs = Array.from({ length: 200 }, (_, i) => i % 2)
    const [lo, hi] = bootstrap(xs)
    expect(lo).toBeLessThan(0.5); expect(hi).toBeGreaterThan(0.5)
    expect(bootstrap(xs)).toEqual([lo, hi])
  })
})
