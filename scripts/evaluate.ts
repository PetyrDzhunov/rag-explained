/**
 * Runs every experiment and writes public/data/results.json. The page, the README and the PDF read that file.
 * Tuning questions pick the settings. Test questions are only used for the reported numbers.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { Bm25 } from '../src/core/bm25.ts'
import { DEFAULT_CHUNKING, chunkCorpus, indexText, withTitle } from '../src/core/chunk.ts'
import type { ChunkOptions } from '../src/core/chunk.ts'
import { rrf } from '../src/core/fusion.ts'
import { bootstrap, hitAt, mean, ndcgAt, recallAt, reciprocalRank, relevantChunks, rng } from '../src/core/metrics.ts'
import { loadReranker } from '../src/core/models.ts'
import { EMBEDDERS, RERANKER, SHIPPED_EMBEDDER, sigmoid } from '../src/core/models-info.ts'
import { DEPTH } from '../src/core/settings.ts'
import { bestSentence, rerank, retrieve } from '../src/core/pipeline.ts'
import { VectorIndex, dot } from '../src/core/vector.ts'
import type { Article, Chunk, Hit, Question } from '../src/core/types.ts'
import { embedAll, embedder } from './lib/embed.ts'
import type { EmbedderName } from './lib/embed.ts'

const read = <T>(f: string) => JSON.parse(readFileSync(f, 'utf8')) as T
const reranker = await loadReranker()
const log = (...a: unknown[]) => console.log(`[${(performance.now() / 1000).toFixed(0)}s]`, ...a)

const own = { articles: read<Article[]>('data/articles.json'), questions: read<Question[]>('data/questions.json') }
const squad = { articles: read<Article[]>('data/squad-articles.json'), questions: read<Question[]>('data/squad-questions.json') }
const sets = {
  own: { ...own, tune: own.questions.slice(0, 40), test: own.questions.slice(40) },
  squad: { ...squad, tune: squad.questions.slice(0, 200), test: squad.questions.slice(200, 500) },
}

interface Row { hit1: number; hit5: number; mrr: number; ndcg: number; recall20: number }
const score = (ranked: Hit[], rel: Set<number>): Row => {
  const ids = ranked.map((h) => h.id)
  return { hit1: hitAt(ids, rel, 1), hit5: hitAt(ids, rel, 5), mrr: reciprocalRank(ids, rel, 10), ndcg: ndcgAt(ids, rel, 10), recall20: recallAt(ids, rel, 20) }
}
const round = (x: number) => Math.round(x * 1000) / 1000
type Summary = Record<keyof Row, { mean: number; low: number; high: number }>
const summarise = (rows: Row[]) => Object.fromEntries((Object.keys(rows[0]) as (keyof Row)[]).map((k) => {
  const xs = rows.map((r) => r[k])
  const [low, high] = bootstrap(xs)
  return [k, { mean: round(mean(xs)), low: round(low), high: round(high) }]
})) as Summary

interface Built { chunks: Chunk[]; bm25: Bm25; vectors: VectorIndex; floats: Float32Array[]; relevant: Map<string, Set<number>> }
async function build(set: { articles: Article[]; questions: Question[] }, name: EmbedderName, chunking: ChunkOptions, text: (c: Chunk) => string = indexText): Promise<Built> {
  const chunks = chunkCorpus(set.articles, chunking)
  const texts = chunks.map(text)
  const floats = await embedAll(name, texts)
  return { chunks, bm25: new Bm25(texts), floats, vectors: VectorIndex.fromFloats(floats), relevant: new Map(set.questions.map((q) => [q.id, relevantChunks(q, chunks)])) }
}

const queryVectors = async (name: EmbedderName, qs: Question[]) => {
  const e = await embedder(name)
  return Promise.all(qs.map((q) => e.query(q.text)))
}
const cheap = (b: Built, q: Question, v: Float32Array) => {
  const keyword = b.bm25.search(q.text, DEPTH.retrieve)
  const vector = b.vectors.search(v, DEPTH.retrieve)
  return { keyword, vector, hybrid: rrf([keyword, vector]).slice(0, DEPTH.retrieve) }
}

// 1. Tuning: which embedding model, chunk size, and does adding the title help?
const tuning: { label: string; group: string; chunks: number; set: string; keyword: number; vector: number; hybrid: number }[] = []
for (const key of ['own', 'squad'] as const) {
  const set = sets[key]
  const trials: [string, string, EmbedderName, ChunkOptions, ((c: Chunk) => string)?][] = [
    ...[40, 80, 120, 200].map((maxWords) => ['size', `${maxWords} words`, SHIPPED_EMBEDDER, { ...DEFAULT_CHUNKING, maxWords }] as [string, string, EmbedderName, ChunkOptions]),
    ['title', 'title added', SHIPPED_EMBEDDER, DEFAULT_CHUNKING, withTitle],
    ['model', 'other model', SHIPPED_EMBEDDER === 'bge' ? 'minilm' : 'bge', DEFAULT_CHUNKING],
  ]
  for (const [group, label, model, chunking, text] of key === 'squad' ? trials.filter((t) => t[1] === '120 words' || t[0] !== 'size') : trials) {
    const b = await build(set, model, chunking, text)
    const vs = await queryVectors(model, set.tune)
    const m = { keyword: [] as number[], vector: [] as number[], hybrid: [] as number[] }
    set.tune.forEach((q, i) => { const r = cheap(b, q, vs[i]); for (const k of ['keyword', 'vector', 'hybrid'] as const) m[k].push(score(r[k], b.relevant.get(q.id)!).mrr) })
    const row = { set: key, group, label: group === 'model' ? EMBEDDERS[model].id.split('/')[1] : label, chunks: b.chunks.length, keyword: round(mean(m.keyword)), vector: round(mean(m.vector)), hybrid: round(mean(m.hybrid)) }
    tuning.push(row)
    log('tune', JSON.stringify(row))
  }
}

// 2. Test: every pipeline on questions that played no part in choosing the settings.
const PIPELINES = ['keyword', 'vector', 'hybrid', 'keyword+rerank', 'vector+rerank', 'hybrid+rerank'] as const
const test: Record<string, { questions: number; chunks: number; pipelines: Record<string, Summary>; byKind?: Record<string, Record<string, number>>; gain: { from: string; to: string; mrr: number; low: number; high: number }[] }> = {}
let ownBuilt!: Built
const topScores = { answerable: [] as number[], unanswerable: [] as number[] }
for (const key of ['own', 'squad'] as const) {
  const set = sets[key]
  const b = await build(set, SHIPPED_EMBEDDER, DEFAULT_CHUNKING)
  if (key === 'own') ownBuilt = b
  const vs = await queryVectors(SHIPPED_EMBEDDER, set.test)
  const rows: Record<string, Row[]> = Object.fromEntries(PIPELINES.map((p) => [p, []]))
  for (const [i, q] of set.test.entries()) {
    const rel = b.relevant.get(q.id)!
    const r = cheap(b, q, vs[i])
    // Score each candidate once, then build the three re-ranked lists from the same scores.
    const lists = [r.keyword, r.vector, r.hybrid].map((l) => l.slice(0, DEPTH.rerank))
    const pool = [...new Set(lists.flat().map((h) => h.id))].map((id) => ({ id, score: 0 }))
    const scores = new Map((await rerank(q.text, pool, b.chunks, reranker)).map((h) => [h.id, h.score]))
    const [k, v, h] = lists.map((l) => l.map(({ id }) => ({ id, score: scores.get(id)! })).sort((x, y) => y.score - x.score || x.id - y.id))
    const all = { keyword: r.keyword, vector: r.vector, hybrid: r.hybrid, 'keyword+rerank': k, 'vector+rerank': v, 'hybrid+rerank': h }
    for (const p of PIPELINES) rows[p].push(score(all[p], rel))
  }
  const gain = ([['keyword', 'hybrid'], ['vector', 'hybrid'], ['hybrid', 'hybrid+rerank']] as const).map(([from, to]) => {
    const d = rows[to].map((r, i) => r.mrr - rows[from][i].mrr)
    const [low, high] = bootstrap(d)
    return { from, to, mrr: round(mean(d)), low: round(low), high: round(high) }
  })
  const kinds = key === 'own' ? Object.fromEntries((['keyword', 'paraphrase', 'concept'] as const).map((kind) => [kind, Object.fromEntries([['n', set.test.filter((q) => q.kind === kind).length], ...PIPELINES.map((p) => [p, round(mean(rows[p].filter((_, i) => set.test[i].kind === kind).map((r) => r.mrr)))])])])) : undefined
  test[key] = { questions: set.test.length, chunks: b.chunks.length, pipelines: Object.fromEntries(PIPELINES.map((p) => [p, summarise(rows[p])])), byKind: kinds, gain }
  log(key, Object.entries(test[key].pipelines).map(([p, s]) => `${p} hit1 ${s.hit1.mean} mrr ${s.mrr.mean} hit5 ${s.hit5.mean}`).join(' | '), JSON.stringify(gain), JSON.stringify(kinds))
}

// 3. How much does int8 compression change the neighbours?
const probes = await queryVectors(SHIPPED_EMBEDDER, sets.own.test)
const overlap = mean(probes.map((v) => {
  const exact = ownBuilt.floats.map((f, id) => [dot(v, f), id]).sort((a, b) => b[0] - a[0]).slice(0, 10).map((x) => x[1])
  const small = new Set(ownBuilt.vectors.search(v, 10).map((h) => h.id))
  return exact.filter((id) => small.has(id)).length / 10
}))

// What does an ordinary cosine look like? Random pairs of passages from different articles.
const next = rng(5)
const pairs: number[] = []
while (pairs.length < 5000) {
  const [a, b] = [0, 0].map(() => Math.floor(next() * ownBuilt.chunks.length))
  if (ownBuilt.chunks[a].article !== ownBuilt.chunks[b].article) pairs.push(dot(ownBuilt.floats[a], ownBuilt.floats[b]))
}
const randomCosine = pairs.sort((a, b) => a - b)[2500]

// 4. Knowing when there is no answer: SQuAD questions have none in our articles.
const engine = { chunks: ownBuilt.chunks, bm25: ownBuilt.bm25, vectors: ownBuilt.vectors, embedder: await embedder(SHIPPED_EMBEDDER), reranker }
const top = async (qs: Question[]) => { const out: number[] = []; for (const q of qs) out.push((await retrieve(q.text, engine)).reranked[0]?.score ?? -20); return out }
const yesTune = await top(sets.own.tune), noTune = await top(squad.questions.slice(500, 540))
topScores.answerable = await top(sets.own.test)
topScores.unanswerable = await top(squad.questions.slice(540, 600))
const candidates = [...yesTune, ...noTune].sort((a, b) => a - b)
let threshold = 0
let bestBalanced = -1
for (const [i, c] of candidates.slice(0, -1).entries()) {
  const t = (c + candidates[i + 1]) / 2
  const balanced = (mean(yesTune.map((s) => +(s >= t))) + mean(noTune.map((s) => +(s < t)))) / 2
  if (balanced > bestBalanced) { bestBalanced = balanced; threshold = t }
}
const refusal = { threshold: round(threshold), keptAnswerable: round(mean(topScores.answerable.map((s) => +(s >= threshold)))), refusedUnanswerable: round(mean(topScores.unanswerable.map((s) => +(s < threshold)))), answerable: topScores.answerable.length, unanswerable: topScores.unanswerable.length, scores: { answerable: topScores.answerable.map(round), unanswerable: topScores.unanswerable.map(round) } }
log('refusal', JSON.stringify({ ...refusal, scores: undefined }), 'int8 overlap', overlap)

// 5. Ready-made runs, so the page shows a full trace before any model is downloaded.
const wanted = read<string[]>('data/examples.json')
const examples = []
for (const text of wanted) {
  const trace = await retrieve(text, engine)
  trace.best = await bestSentence(text, trace.reranked.slice(0, DEPTH.prompt), engine)
  const q = own.questions.find((x) => x.text === text)
  const trim = (hits: Hit[], n: number) => hits.slice(0, n).map((h) => ({ id: h.id, score: Math.round(h.score * 1e4) / 1e4 }))
  examples.push({ ...trace, keyword: trim(trace.keyword, DEPTH.retrieve), vector: trim(trace.vector, DEPTH.retrieve), fused: trim(trace.fused, DEPTH.retrieve), reranked: trim(trace.reranked, DEPTH.rerank), relevant: q ? [...ownBuilt.relevant.get(q.id)!] : null })
  log('example', text, '=>', trace.best && ownBuilt.chunks[trace.best.id].text.slice(trace.best.start, trace.best.end), round(sigmoid(trace.reranked[0].score)))
}
writeFileSync('public/data/examples.json', JSON.stringify(examples))
writeFileSync('public/data/results.json', JSON.stringify({
  settings: { embedder: EMBEDDERS[SHIPPED_EMBEDDER].id, reranker: RERANKER, chunking: DEFAULT_CHUNKING, depth: DEPTH, tuneQuestions: { own: sets.own.tune.length, squad: sets.squad.tune.length } },
  tuning, test, int8Overlap: round(overlap), randomCosine: round(randomCosine), refusal,
}, null, 1))
log('done')
