import { useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { DEPTH } from '../core/settings.ts'
import { SYSTEM_PROMPT, buildPrompt } from '../core/prompt.ts'
import type { Hit, Trace } from '../core/types.ts'
import type { Corpus, Example, Results } from '../data.ts'
import type { Status } from '../useEngine.ts'
import { ClaudeAnswer } from './ClaudeAnswer.tsx'

export const STAGES = [
  { key: 'keyword', name: 'Keyword search', hint: 'Which passages use the same words?', color: 'var(--keyword)' },
  { key: 'vector', name: 'Vector search', hint: 'Which passages mean the same?', color: 'var(--vector)' },
  { key: 'fused', name: 'Merged', hint: 'Both lists combined by rank', color: 'var(--fused)' },
  { key: 'reranked', name: 'Re-ranked', hint: 'Best 20 read again, with the question', color: 'var(--rerank)' },
] as const
type StageKey = (typeof STAGES)[number]['key']
const ROWS = 6

interface Props {
  corpus: Corpus; examples: Example[]; results: Results; trace: Trace; relevant: number[] | null; status: Status
  onAsk: (q: string) => void; onExample: (e: Example) => void; selected: number; onSelect: (id: number) => void
}

export function Playground({ corpus, examples, results, trace, relevant, status, onAsk, onExample, selected, onSelect }: Props) {
  const [text, setText] = useState('')
  const submit = (e: FormEvent) => { e.preventDefault(); const q = text.trim(); if (q) onAsk(q) }
  const gold = useMemo(() => new Set(relevant ?? []), [relevant])
  const top = trace.reranked.slice(0, DEPTH.prompt)
  const covered = trace.reranked.length === 0 || trace.reranked[0].score >= results.refusal.threshold
  const prompt = useMemo(() => buildPrompt(trace.question, trace.reranked.slice(0, DEPTH.prompt).map((h) => corpus.chunks[h.id])), [trace, corpus])

  return (
    <div className="playground">
      <form className="ask" onSubmit={submit}>
        <label htmlFor="q">Ask about vector search, embeddings, re-ranking or RAG</label>
        <div className="ask-row">
          <input id="q" value={text} onChange={(e) => setText(e.target.value)} placeholder="How do I make vectors take less memory?" maxLength={300} autoComplete="off" enterKeyHint="search" />
          <button type="submit" disabled={!text.trim()}>Ask</button>
        </div>
      </form>
      <div className="examples" role="group" aria-label="Saved questions">
        {examples.map((e) => (
          <button key={e.question} type="button" aria-pressed={e.question === trace.question} onClick={() => { setText(''); onExample(e) }}>{e.question}</button>
        ))}
      </div>
      <StatusLine status={status} trace={trace} />

      <h3 className="asked">{trace.question}</h3>
      <RankFlow corpus={corpus} trace={trace} gold={gold} selected={selected} onSelect={onSelect} />
      <p className="note">
        <span className="swipe">Swipe the chart sideways to see all four stages. </span>Each line follows one passage from stage to stage. Select a passage to see why it ranks where it does.
        {relevant && <> <span className="gold-mark">✓</span> marks passages our labelled test set counts as right answers.</>}
      </p>
      {gold.size > 0 && trace.reranked.length > 0 && !top.some((h) => gold.has(h.id)) && (
        <p className="missed"><b>This one goes wrong.</b> {trace.fused.slice(0, DEPTH.rerank).some((h) => gold.has(h.id)) ? 'The right passage was on the shortlist, but the re-ranker left it out of the top 4.' : 'Neither search put the right passage on the shortlist, so the re-ranker never had a chance.'} We left it in because failures like this are what the evaluation is for.</p>
      )}

      <div className="outcome">
        <section className="answer" aria-live="polite">
          <h3>Answer</h3>
          {trace.reranked.length === 0 ? <p className="muted">{status.state === 'failed' ? 'No answer, because the search did not finish.' : 'Waiting for the re-ranker…'}</p>
            : !covered ? (
              <p className="refusal"><strong>These articles don’t seem to cover that.</strong> Even the best passage scored below the cut-off, so the honest answer is “I don’t know”. A model that was handed these passages anyway might invent something.</p>
            ) : trace.best ? <BestSentence corpus={corpus} trace={trace} /> : <p className="muted">Finding the best sentence…</p>}
          {covered && top.length > 0 && <ClaudeAnswer key={trace.question} prompt={prompt} />}
          {top.length > 0 && <details><summary>The exact prompt a language model receives</summary><pre><b>Instructions</b>{'\n'}{SYSTEM_PROMPT}{'\n\n'}<b>Message</b>{'\n'}{prompt}</pre></details>}
        </section>
        <Why corpus={corpus} trace={trace} id={selected} isGold={gold.has(selected)} cutoff={results.refusal.threshold} />
      </div>
    </div>
  )
}

function StatusLine({ status, trace }: { status: Status; trace: Trace }) {
  const mb = (n: number) => (n / 1e6).toFixed(0)
  if (status.state === 'loading') {
    return (
      <div className="status" role="status">
        <span>Getting the two models. This happens once, then your browser keeps them. {status.total > 0 && `${mb(status.loaded)} of ${mb(status.total)} MB`}</span>
        <progress value={status.total ? status.loaded : undefined} max={status.total || undefined} aria-label="Model download" />
      </div>
    )
  }
  if (status.state === 'failed') return <p className="status error" role="alert">The search could not run: {status.message} Ask again to retry. The saved questions below still work.</p>
  if (status.state === 'searching') return <p className="status" role="status">Searching…</p>
  const { embed, search, rerank } = trace.ms
  if (status.state === 'done') return <p className="status" role="status">Ran in your browser: embedding the question {embed.toFixed(0)} ms, both searches {search.toFixed(0)} ms, re-ranking {rerank.toFixed(0)} ms.</p>
  return <p className="status">This is a saved run. Ask your own question to run the models in your browser.</p>
}

/** The signature figure: four ranked lists, with a line for every passage that survives from one to the next. */
function RankFlow({ corpus, trace, gold, selected, onSelect }: { corpus: Corpus; trace: Trace; gold: Set<number>; selected: number; onSelect: (id: number) => void }) {
  const [hover, setHover] = useState<number | null>(null)
  const active = hover ?? selected
  const lists = STAGES.map((s) => trace[s.key].slice(0, ROWS))
  // Column edges in percent, matching the CSS grid: four 22% columns with 4% gaps.
  const left = (c: number) => c * 26
  const y = (r: number) => ((r + 0.5) / ROWS) * 100
  const lines: { id: number; from: number; to: number; a: number; b: number }[] = []
  // Keyword and vector both feed "Merged"; keyword lines pass behind the vector column.
  for (const [from, to] of [[0, 2], [1, 2], [2, 3]]) {
    lists[from].forEach((h, a) => { const b = lists[to].findIndex((x) => x.id === h.id); if (b >= 0) lines.push({ id: h.id, from, to, a, b }) })
  }
  return (
    <div className="flow-scroll" tabIndex={0} role="region" aria-label="Rankings at each stage">
      <div className="flow">
        <div className="flow-heads">
          {STAGES.map((s) => <div key={s.key} style={{ '--c': s.color } as React.CSSProperties}><strong>{s.name}</strong><span>{s.hint}</span></div>)}
        </div>
        <div className="flow-body">
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            {lines.map((l) => {
              const x1 = left(l.from) + 22, x2 = left(l.to)
              const bend = Math.min(2, (x2 - x1) / 2)
              const d = l.to - l.from === 2
                ? `M${x1} ${y(l.a)} C${x1 + bend} ${y(l.a)} ${x1 + bend} ${y(l.a)} ${x1 + 4} ${y(l.a)} L${x2 - 4} ${y(l.a)} C${x2 - 2} ${y(l.a)} ${x2 - 2} ${y(l.b)} ${x2} ${y(l.b)}`
                : `M${x1} ${y(l.a)} C${x1 + bend} ${y(l.a)} ${x2 - bend} ${y(l.b)} ${x2} ${y(l.b)}`
              return <path key={`${l.from}-${l.id}`} d={d} className={l.id === active ? 'on' : ''} style={{ stroke: STAGES[l.from].color }} vectorEffect="non-scaling-stroke" />
            })}
          </svg>
          {lists.map((list, c) => (
            <ol key={STAGES[c].key} style={{ '--c': STAGES[c].color } as React.CSSProperties} aria-label={STAGES[c].name}>
              {list.map((h, r) => (
                <li key={h.id}>
                  <button type="button" className={`cell${h.id === active ? ' on' : ''}`} aria-pressed={h.id === selected} onClick={() => onSelect(h.id)} onMouseEnter={() => setHover(h.id)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(h.id)} onBlur={() => setHover(null)}>
                    <span className="rank">{r + 1}</span>
                    <span className="cell-text"><b>{corpus.chunks[h.id].title}</b><i>{corpus.chunks[h.id].text}</i></span>
                    {gold.has(h.id) && <span className="gold-mark" role="img" aria-label="right answer">✓</span>}
                  </button>
                </li>
              ))}
              {list.length === 0 && <li className="empty">{c === 0 && trace.vector.length > 0 ? 'No passage shares a word with the question' : 'Waiting…'}</li>}
            </ol>
          ))}
        </div>
      </div>
    </div>
  )
}

function BestSentence({ corpus, trace }: { corpus: Corpus; trace: Trace }) {
  const best = trace.best!
  const chunk = corpus.chunks[best.id]
  const source = corpus.articles.get(chunk.article)!
  return (
    <>
      <blockquote>
        <span className="ctx">{chunk.text.slice(0, best.start)}</span><mark>{chunk.text.slice(best.start, best.end)}</mark><span className="ctx">{chunk.text.slice(best.end)}</span>
      </blockquote>
      <p className="source">From <a href={source.url}>{source.title}</a>, {source.project} documentation. The highlighted sentence is the one the re-ranker scores highest. It is a quote, so nothing here is made up.</p>
    </>
  )
}

const rankOf = (hits: Hit[], id: number) => { const i = hits.findIndex((h) => h.id === id); return i < 0 ? null : i + 1 }

function Why({ corpus, trace, id, isGold, cutoff }: { corpus: Corpus; trace: Trace; id: number; isGold: boolean; cutoff: number }) {
  const chunk = corpus.chunks[id]
  const parts = corpus.bm25.explain(trace.question, id).slice(0, 6)
  const max = Math.max(...parts.map((p) => p.score), 0.001)
  const cosine = trace.vector.find((h) => h.id === id)?.score
  const cross = trace.reranked.find((h) => h.id === id)?.score
  const ranks = Object.fromEntries(STAGES.map((s) => [s.key, rankOf(trace[s.key], id)])) as Record<StageKey, number | null>
  return (
    <section className="why">
      <h3>Why this passage?</h3>
      <p className="why-title"><strong>{chunk.title}</strong>{isGold && <span className="gold-tag"><span className="gold-mark">✓</span> labelled right answer</span>}</p>
      <p className="why-text">{chunk.text}</p>
      <dl className="ranks">
        {STAGES.map((s) => <div key={s.key} style={{ '--c': s.color } as React.CSSProperties}><dt>{s.name}</dt><dd>{ranks[s.key] ? `#${ranks[s.key]}` : 'not found'}</dd></div>)}
      </dl>
      <h4>Words it shares with the question</h4>
      {parts.some((p) => p.score > 0) ? (
        <ul className="bars">
          {parts.map((p) => <li key={p.term}><span>{p.term}</span><span className="bar"><i style={{ width: `${(p.score / max) * 100}%` }} /></span><span className="num">{p.score ? p.score.toFixed(1) : 'absent'}</span></li>)}
        </ul>
      ) : <p className="muted">None. Only the meaning can match here, which is exactly what embeddings are for.</p>}
      <p className="scores">
        {cosine !== undefined ? <>Similarity of meaning (cosine): <b>{cosine.toFixed(2)}</b>. </> : 'Not among the 50 closest in meaning. '}
        {cross !== undefined ? <>Re-ranker score: <b>{cross.toFixed(1)}</b>. Above 0 is a confident match, and below {cutoff.toFixed(1)} we treat the question as not covered.</> : trace.reranked.length > 0 ? 'It did not make the shortlist of 20, so the re-ranker never read it.' : ''}
      </p>
    </section>
  )
}
