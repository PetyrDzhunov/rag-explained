import { useMemo, useState } from 'react'
import { rrf } from '../core/fusion.ts'
import type { Trace } from '../core/types.ts'
import type { Corpus } from '../data.ts'

export function Fusion({ corpus, trace }: { corpus: Corpus; trace: Trace }) {
  const [k, setK] = useState(60)
  const rows = useMemo(() => {
    const rank = (hits: { id: number }[], id: number) => hits.findIndex((h) => h.id === id) + 1
    return rrf([trace.keyword, trace.vector], k).slice(0, 6).map((h) => ({ id: h.id, kw: rank(trace.keyword, h.id), vec: rank(trace.vector, h.id), score: h.score }))
  }, [trace, k])
  const max = rows[0]?.score ?? 1
  const share = (rank: number) => (rank ? ((1 / (k + rank)) / max) * 100 : 0)
  return (
    <figure className="fig">
      <div className="controls"><label>Constant k: <b>{k}</b><input type="range" min={1} max={100} value={k} onChange={(e) => setK(+e.target.value)} /></label></div>
      <ul className="legend"><li><i style={{ background: 'var(--keyword)' }} />points from keyword search</li><li><i style={{ background: 'var(--vector)' }} />points from vector search</li></ul>
      <ol className="fusion">
        {rows.map((r) => (
          <li key={r.id}>
            <span className="fusion-title">{corpus.chunks[r.id].title}: <i>{corpus.chunks[r.id].text}</i></span>
            <span className="stack" role="img" aria-label={`Keyword rank ${r.kw || 'none'}, vector rank ${r.vec || 'none'}`}><i style={{ width: `${share(r.kw)}%`, background: 'var(--keyword)' }} /><i style={{ width: `${share(r.vec)}%`, background: 'var(--vector)' }} /></span>
            <span className="num">{r.kw ? `#${r.kw}` : 'none'} + {r.vec ? `#${r.vec}` : 'none'}</span>
          </li>
        ))}
      </ol>
      <figcaption>For the question “{trace.question}”. With a small k, first place counts for much more than second. With a large k, being in both lists matters most.</figcaption>
    </figure>
  )
}
