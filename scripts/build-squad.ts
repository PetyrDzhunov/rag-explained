/** Turns SQuAD v1.1 dev into articles plus a fixed random sample of 600 questions. Usage: tsx scripts/build-corpus.ts <dev-v1.1.json> */
import { readFileSync, writeFileSync } from 'node:fs'
import { rng } from '../src/core/metrics.ts'
import type { Answer, Article, Question } from '../src/core/types.ts'

interface Squad { data: { title: string; paragraphs: { context: string; qas: { id: string; question: string; answers: { text: string; answer_start: number }[] }[] }[] }[] }

const squad = JSON.parse(readFileSync(process.argv[2], 'utf8')) as Squad
const articles: Article[] = []
const questions: Question[] = []
let skipped = 0

for (const a of squad.data) {
  let text = ''
  for (const p of a.paragraphs) {
    // A few contexts contain blank lines; keep the length so offsets stay valid.
    const context = p.context.replace(/\n/g, ' ')
    if (text) text += '\n\n'
    const base = text.length
    text += context
    for (const q of p.qas) {
      const answers: Answer[] = []
      for (const { text: found, answer_start } of q.answers) {
        const answer = { article: a.title, start: base + answer_start, end: base + answer_start + found.length, text: found }
        if (context.slice(answer_start, answer_start + found.length) !== found.replace(/\n/g, ' ')) skipped++
        else if (!answers.some((x) => x.start === answer.start && x.end === answer.end)) answers.push(answer)
      }
      if (answers.length) questions.push({ id: q.id, text: q.question.trim().replace(/\s+/g, ' '), answers })
    }
  }
  articles.push({ id: a.title, title: a.title.replace(/_/g, ' '), text })
}

const next = rng(2026)
const sample = questions.map((q) => [next(), q] as const).sort((a, b) => a[0] - b[0]).slice(0, 600).map(([, q]) => q)

writeFileSync('data/squad-articles.json', JSON.stringify(articles))
writeFileSync('data/squad-questions.json', JSON.stringify(sample))
console.log(`${articles.length} articles, ${questions.length} questions, ${skipped} misaligned answers skipped`)
