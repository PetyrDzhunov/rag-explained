/** Checks the hand-labelled quotes against the articles and stores them as character offsets. */
import { readFileSync, writeFileSync } from 'node:fs'
import { rng } from '../src/core/metrics.ts'
import type { Answer, Article, Question } from '../src/core/types.ts'

interface Draft { text: string; kind: Question['kind']; answers: { article: string; quote: string }[] }
const articles = new Map((JSON.parse(readFileSync('data/articles.json', 'utf8')) as Article[]).map((a) => [a.id, a]))
const draft = JSON.parse(readFileSync('data/questions.draft.json', 'utf8')) as Draft[]

const questions = draft.map((d, i): Question => ({
  id: `q${String(i + 1).padStart(3, '0')}`, text: d.text, kind: d.kind,
  answers: d.answers.flatMap(({ article, quote }): Answer[] => {
    const text = articles.get(article)?.text ?? ''
    const found: Answer[] = []
    // Some articles repeat a passage word for word. Every copy is a right answer.
    for (let at = text.indexOf(quote); at >= 0; at = text.indexOf(quote, at + 1)) found.push({ article, start: at, end: at + quote.length, text: quote })
    if (!found.length || quote.includes('\n')) throw new Error(`Quote not found in ${article}: ${quote}`)
    return found
  }),
}))
// Shuffle once with a fixed seed, so the first 40 (tuning) and the rest (reporting) are mixed alike.
const next = rng(11)
const shuffled = questions.map((q) => [next(), q] as const).sort((a, b) => a[0] - b[0]).map(([, q]) => q)
writeFileSync('data/questions.json', JSON.stringify(shuffled, null, 1))
console.log(shuffled.length, 'questions')
