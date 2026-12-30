/** Checks the hand-labelled quotes against the articles and stores them as character offsets. */
import { readFileSync, writeFileSync } from 'node:fs'
import { rng } from '../src/core/metrics.ts'
import type { Answer, Article, Question } from '../src/core/types.ts'

interface Draft { text: string; kind: Question['kind']; answers: { article: string; quote: string }[] }
const articles = new Map((JSON.parse(readFileSync('data/articles.json', 'utf8')) as Article[]).map((a) => [a.id, a]))
const draft = JSON.parse(readFileSync('data/questions.draft.json', 'utf8')) as Draft[]

const questions = draft.map((d, i): Question => ({
  id: `q${String(i + 1).padStart(3, '0')}`, text: d.text, kind: d.kind,
  answers: d.answers.map(({ article, quote }): Answer => {
    const start = articles.get(article)?.text.indexOf(quote) ?? -1
    if (start < 0 || quote.includes('\n')) throw new Error(`Quote not found in ${article}: ${quote}`)
    return { article, start, end: start + quote.length, text: quote }
  }),
}))
// Shuffle once with a fixed seed, so the first 40 (tuning) and the rest (reporting) are mixed alike.
const next = rng(11)
const shuffled = questions.map((q) => [next(), q] as const).sort((a, b) => a[0] - b[0]).map(([, q]) => q)
writeFileSync('data/questions.json', JSON.stringify(shuffled, null, 1))
console.log(shuffled.length, 'questions')
