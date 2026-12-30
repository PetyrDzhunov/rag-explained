import { useState } from 'react'
import { hitAt, ndcgAt, precisionAt, reciprocalRank } from '../core/metrics.ts'

export function MetricsLab() {
  const [right, setRight] = useState<Set<number>>(new Set([2, 5]))
  const ids = Array.from({ length: 10 }, (_, i) => i)
  const toggle = (i: number) => setRight((s) => { const n = new Set(s); if (n.has(i)) n.delete(i); else n.add(i); return n })
  const f = (x: number) => x.toFixed(2)
  const first = ids.find((i) => right.has(i))
  const cards = [
    ['Hit@5', f(hitAt(ids, right, 5)), 'Is there a right answer in the top 5? Yes is 1, no is 0. The model only reads the first few results, so a miss here usually means no answer.'],
    ['MRR', f(reciprocalRank(ids, right)), first === undefined ? 'Nothing right was found, so 0.' : `The first right answer is at place ${first + 1}, so 1 ÷ ${first + 1}.`],
    ['Precision@5', f(precisionAt(ids, right, 5)), 'How much of the top 5 is right. The rest is noise the model has to read past.'],
    ['nDCG@10', f(ndcgAt(ids, right, 10)), 'Rewards every right answer, and more the higher it stands. 1 means no ordering could be better.'],
  ]
  return (
    <figure className="fig">
      <p className="fig-lead">Here are ten search results. Click the ones that answer the question.</p>
      <div className="toggles">{ids.map((i) => <button key={i} type="button" aria-pressed={right.has(i)} onClick={() => toggle(i)}><small>{i + 1}</small>{right.has(i) ? '✓' : '·'}</button>)}</div>
      <dl className="cards">{cards.map(([n, v, d]) => <div key={n}><dt>{n}</dt><dd>{v}</dd><p>{d}</p></div>)}</dl>
    </figure>
  )
}
