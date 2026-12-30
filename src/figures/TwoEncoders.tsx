import type { Trace } from '../core/types.ts'
import type { Corpus } from '../data.ts'

export function TwoEncoders({ corpus, trace }: { corpus: Corpus; trace: Trace }) {
  const moves = trace.reranked.slice(0, 5).map((h, i) => ({ id: h.id, now: i + 1, was: trace.fused.findIndex((x) => x.id === h.id) + 1, score: h.score }))
  return (
    <figure className="fig">
      <div className="encoders">
        <div>
          <h4>Embedding model</h4>
          <div className="enc"><span className="box">question</span><span className="arrow">→</span><span className="box model v">model</span><span className="arrow">→</span><span className="box">vector</span></div>
          <div className="enc"><span className="box">passage</span><span className="arrow">→</span><span className="box model v">model</span><span className="arrow">→</span><span className="box">vector</span></div>
          <p>Reads each text alone. Passage vectors are computed once, in advance, so a search takes milliseconds.</p>
        </div>
        <div>
          <h4>Cross-encoder</h4>
          <div className="enc tall"><span className="box">question<br />+ passage</span><span className="arrow">→</span><span className="box model r">model</span><span className="arrow">→</span><span className="box">score</span></div>
          <p>Reads both together, so it can tell “X replaces Y” from “Y replaces X”. Nothing can be prepared ahead of time, so it only gets the best 20.</p>
        </div>
      </div>
      {moves.length > 0 && (
        <table className="moves">
          <caption>What the cross-encoder changed for “{trace.question}”</caption>
          <thead><tr><th>Now</th><th>Before</th><th>Passage</th><th>Score</th></tr></thead>
          <tbody>{moves.map((m) => <tr key={m.id}><td><b>{m.now}</b></td><td>{m.was}{m.was > m.now ? <span className="up"> ▲ {m.was - m.now}</span> : m.was < m.now ? <span className="down"> ▼ {m.now - m.was}</span> : ''}</td><td>{corpus.chunks[m.id].title}: <span className="muted">{corpus.chunks[m.id].text.slice(0, 90)}…</span></td><td className="num">{m.score.toFixed(1)}</td></tr>)}</tbody>
        </table>
      )}
    </figure>
  )
}
