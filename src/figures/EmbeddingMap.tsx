import { useMemo, useRef, useState } from 'react'
import type { Corpus } from '../data.ts'

const PROJECTS = ['OpenSearch', 'Milvus', 'Sentence Transformers']
const W = 1000, H = 560, PAD = 20
const px = (x: number) => PAD + (x / 1000) * (W - 2 * PAD)
const py = (y: number) => PAD + (y / 1000) * (H - 2 * PAD)

export function EmbeddingMap({ corpus, selected, onSelect }: { corpus: Corpus; selected: number; onSelect: (id: number) => void }) {
  const [hover, setHover] = useState<number | null>(null)
  const svg = useRef<SVGSVGElement>(null)
  const near = useMemo(() => corpus.vectors.search(corpus.vectors.row(selected), 6).filter((h) => h.id !== selected).slice(0, 5), [corpus, selected])
  const dots = useMemo(() => corpus.map.map((p, i) => <circle key={i} cx={px(p.x)} cy={py(p.y)} r={4.5} className={`p${PROJECTS.indexOf(corpus.articles.get(corpus.chunks[i].article)!.project)}`} />), [corpus])
  // One listener finds the closest dot, so small dots are still easy to hit.
  const closest = (e: React.PointerEvent | React.MouseEvent) => {
    const r = svg.current!.getBoundingClientRect()
    const x = ((e.clientX - r.left) / r.width) * W, y = ((e.clientY - r.top) / r.height) * H
    let best = -1, d = 900
    corpus.map.forEach((p, i) => { const q = (px(p.x) - x) ** 2 + (py(p.y) - y) ** 2; if (q < d) { d = q; best = i } })
    return best < 0 ? null : best
  }
  const at = (id: number) => corpus.map[id]
  const tip = hover === null ? null : corpus.chunks[hover]
  return (
    <figure className="fig">
      <ul className="legend">{PROJECTS.map((p, i) => <li key={p}><i className={`p${i}`} />{p} docs</li>)}</ul>
      <div className="map-wrap">
        <svg ref={svg} viewBox={`0 0 ${W} ${H}`} className="map" role="img" aria-label={`Map of ${corpus.chunks.length} passages. Passages with similar meaning sit close together.`} onPointerMove={(e) => setHover(closest(e))} onPointerLeave={() => setHover(null)} onClick={(e) => { const c = closest(e); if (c !== null) onSelect(c) }}>
          <g className="dots">{dots}</g>
          {near.map((h) => <line key={h.id} x1={px(at(selected).x)} y1={py(at(selected).y)} x2={px(at(h.id).x)} y2={py(at(h.id).y)} />)}
          {near.map((h) => <circle key={h.id} cx={px(at(h.id).x)} cy={py(at(h.id).y)} r={8} className="near" />)}
          <circle cx={px(at(selected).x)} cy={py(at(selected).y)} r={11} className="sel" />
        </svg>
        {tip && hover !== null && (
          <div className="tip" style={{ left: `${(px(at(hover).x) / W) * 100}%`, top: `${(py(at(hover).y) / H) * 100}%`, transform: `translate(${at(hover).x > 600 ? '-105%' : '5%'}, ${at(hover).y > 500 ? '-105%' : '10%'})` }}><b>{tip.title}</b>{tip.text.slice(0, 150)}…</div>
        )}
      </div>
      <figcaption>Each dot is one passage. Click a dot to connect it to its five nearest neighbours.</figcaption>
      <div className="neighbours">
        <p><b>Selected:</b> {corpus.chunks[selected].title}. <span className="muted">{corpus.chunks[selected].text.slice(0, 160)}…</span></p>
        <ol>{near.map((h) => <li key={h.id}><button type="button" onClick={() => onSelect(h.id)}><span className="num">{h.score.toFixed(2)}</span><span><b>{corpus.chunks[h.id].title}</b> {corpus.chunks[h.id].text.slice(0, 100)}…</span></button></li>)}</ol>
      </div>
      <p className="note">The real space has {corpus.vectors.dim} dimensions. Flattening it to two loses a lot, so some true neighbours look far apart. The scores use all {corpus.vectors.dim}.</p>
    </figure>
  )
}
