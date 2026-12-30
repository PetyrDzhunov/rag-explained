import { useState } from 'react'
import type { Metric, Results } from '../data.ts'

const PIPES: [string, string, string][] = [
  ['keyword', 'Keyword', 'var(--keyword)'], ['vector', 'Vector', 'var(--vector)'], ['hybrid', 'Merged', 'var(--fused)'],
  ['keyword+rerank', 'Keyword, re-ranked', 'var(--rerank)'], ['vector+rerank', 'Vector, re-ranked', 'var(--rerank)'], ['hybrid+rerank', 'Merged, re-ranked', 'var(--rerank)'],
]
const NAMES = Object.fromEntries(PIPES.map(([k, n]) => [k, n]))
const METRICS: Record<Metric, string> = {
  hit1: 'Right answer in first place', hit5: 'Right answer in the top 5', mrr: 'MRR (how high the first right answer is)', ndcg: 'nDCG@10 (quality of the whole order)', recall20: 'Recall@20 (what the re-ranker gets to see)',
}
const pct = (x: number) => `${Math.round(x * 100)}%`
const signed = (x: number) => `${x > 0 ? '+' : x < 0 ? '−' : ''}${Math.abs(x).toFixed(3)}`

export function ResultsView({ results }: { results: Results }) {
  const [set, setSet] = useState<'own' | 'squad'>('own')
  const [metric, setMetric] = useState<Metric>('hit1')
  const t = results.test[set]
  const show = (x: number) => (metric === 'hit1' || metric === 'hit5' ? pct(x) : x.toFixed(2))
  return (
    <div className="results">
      <div className="controls">
        <div className="seg" role="group" aria-label="Question set">
          <button type="button" aria-pressed={set === 'own'} onClick={() => setSet('own')}>This demo’s articles</button>
          <button type="button" aria-pressed={set === 'squad'} onClick={() => setSet('squad')}>SQuAD benchmark</button>
        </div>
        <label>Measure <select value={metric} onChange={(e) => setMetric(e.target.value as Metric)}>{Object.entries(METRICS).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>
      </div>
      <p className="muted">{set === 'own'
        ? `${t.questions} test questions about ${t.chunks.toLocaleString('en')} passages. A Claude model wrote them from the articles, without seeing the search system.`
        : `${t.questions} test questions about ${t.chunks.toLocaleString('en')} Wikipedia passages. People wrote the questions and marked the answers (Rajpurkar et al., 2016).`}</p>

      <figure className="fig dots" aria-label={`${METRICS[metric]} for each pipeline`}>
        <figcaption><b>{METRICS[metric]}</b></figcaption>
        {PIPES.map(([k, name, color]) => {
          const v = t.pipelines[k][metric]
          return (
            <div className="dot-row" key={k} title={`${name}: ${show(v.mean)} (95% interval ${show(v.low)} to ${show(v.high)})`}>
              <span className="dot-name">{name}</span>
              <span className="track"><i className="ci" style={{ left: `${v.low * 100}%`, width: `${(v.high - v.low) * 100}%`, background: color }} /><i className="dot" style={{ left: `${v.mean * 100}%`, background: color }} /></span>
              <span className="num"><b>{show(v.mean)}</b> <small>{show(v.low)} to {show(v.high)}</small></span>
            </div>
          )
        })}
        <div className="dot-row axis" aria-hidden="true"><span /><span className="track"><small style={{ left: 0 }}>0</small><small style={{ left: '50%' }}>{show(0.5)}</small><small style={{ left: '100%' }}>{show(1)}</small></span><span /></div>
      </figure>
      <p className="note">The dot is the average. The bar is a 95% bootstrap interval: how far the average could move with a different draw of questions.</p>

      <h3>Did each step really help?</h3>
      <ul className="gains">
        {t.gain.map((g) => {
          const sure = g.low > 0 ? 'better' : g.high < 0 ? 'worse' : 'unclear'
          return <li key={g.from + g.to} className={sure}><b>{signed(g.mrr)}</b><span>{NAMES[g.from]} → {NAMES[g.to]}</span><small>{sure === 'unclear' ? 'Could be chance' : sure === 'better' ? 'Unlikely to be chance' : 'Worse, and unlikely to be chance'}: the change in MRR lies between {signed(g.low)} and {signed(g.high)}</small></li>
        })}
      </ul>

      {t.byKind && (
        <div className="table-wrap"><table>
          <caption>MRR by the kind of question</caption>
          <thead><tr><th>Question</th><th>Count</th><th>Keyword</th><th>Vector</th><th>Merged</th><th>Merged, re-ranked</th></tr></thead>
          <tbody>{Object.entries(t.byKind).map(([k, r]) => <tr key={k}><th scope="row">{({ keyword: 'Names an exact term', paraphrase: 'Uses other words', concept: 'Asks why or how' } as Record<string, string>)[k]}</th><td>{r.n}</td>{['keyword', 'vector', 'hybrid', 'hybrid+rerank'].map((p) => <td key={p}>{r[p].toFixed(2)}</td>)}</tr>)}</tbody>
        </table></div>
      )}

      <details><summary>All numbers as a table</summary>
        <div className="table-wrap"><table>
          <thead><tr><th>Pipeline</th><th>Hit@1</th><th>Hit@5</th><th>MRR</th><th>nDCG@10</th><th>Recall@20</th></tr></thead>
          <tbody>{PIPES.map(([k, n]) => <tr key={k}><th scope="row">{n}</th>{(['hit1', 'hit5', 'mrr', 'ndcg', 'recall20'] as Metric[]).map((m) => <td key={m}>{t.pipelines[k][m].mean.toFixed(3)}</td>)}</tr>)}</tbody>
        </table></div>
      </details>
      <details><summary>How the settings were chosen</summary>
        <p>These trials used {results.settings.tuneQuestions.own} separate tuning questions ({results.settings.tuneQuestions.squad} for SQuAD). None of them appear in the results above, so the settings could not be fitted to the test. Values are MRR. With this few questions, gaps of a few hundredths are mostly noise, so we kept a common chunk size of {results.settings.chunking.maxWords} words. The embedding model was decided by SQuAD, where the gap was clear.</p>
        <div className="table-wrap"><table>
          <thead><tr><th>Trial</th><th>Question set</th><th>Passages</th><th>Keyword</th><th>Vector</th><th>Merged</th></tr></thead>
          <tbody>{results.tuning.map((r) => <tr key={r.set + r.group + r.label}><th scope="row">{r.label}</th><td>{r.set === 'own' ? 'This demo' : 'SQuAD'}</td><td>{r.chunks}</td><td>{r.keyword.toFixed(3)}</td><td>{r.vector.toFixed(3)}</td><td>{r.hybrid.toFixed(3)}</td></tr>)}</tbody>
        </table></div>
      </details>
    </div>
  )
}

/** Two strips of dots: scores of questions we can answer, and of questions we cannot. */
export function Refusal({ results }: { results: Results }) {
  const r = results.refusal
  const lo = -12, hi = 12
  const x = (s: number) => ((Math.max(lo, Math.min(hi, s)) - lo) / (hi - lo)) * 100
  return (
    <figure className="fig refusal-fig">
      {([['Answerable', r.scores.answerable, 'var(--rerank)'], ['Not in the articles', r.scores.unanswerable, 'var(--ink-2)']] as const).map(([name, scores, c]) => (
        <div className="strip" key={name}><span>{name}</span><span className="track">{scores.map((s, i) => <i key={i} style={{ left: `${x(s)}%`, background: c }} />)}<i className="cut" style={{ left: `${x(r.threshold)}%` }} /></span></div>
      ))}
      <figcaption>The re-ranker’s best score for each question. The vertical line is the cut-off. It keeps {pct(r.keptAnswerable)} of {r.answerable} answerable questions and turns away {pct(r.refusedUnanswerable)} of {r.unanswerable} questions the articles cannot answer.</figcaption>
    </figure>
  )
}
