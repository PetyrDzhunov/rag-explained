import { useMemo, useState } from 'react'
import { chunkArticle } from '../core/chunk.ts'

export function Chunking({ text, chosen }: { text: string; chosen: { maxWords: number; overlapSentences: number } }) {
  const [maxWords, setMax] = useState(60)
  const [overlap, setOverlap] = useState(1)
  const chunks = useMemo(() => chunkArticle({ id: 's', title: 's', text }, { maxWords, overlapSentences: overlap }), [text, maxWords, overlap])
  // Cut the text wherever a chunk starts or ends, so shared sentences can be drawn differently.
  const cuts = [...new Set([0, text.length, ...chunks.flatMap((c) => [c.start, c.end])])].sort((a, b) => a - b)
  return (
    <figure className="fig">
      <div className="controls">
        <label>Longest chunk: <b>{maxWords} words</b><input type="range" min={20} max={200} step={10} value={maxWords} onChange={(e) => setMax(+e.target.value)} /></label>
        <label>Sentences repeated: <b>{overlap}</b><input type="range" min={0} max={2} value={overlap} onChange={(e) => setOverlap(+e.target.value)} /></label>
        <output><b>{chunks.length}</b> chunks</output>
      </div>
      <div className="chunk-text">
        {cuts.slice(0, -1).map((a, i) => {
          const b = cuts[i + 1]
          const inside = chunks.filter((c) => c.start <= a && c.end >= b)
          if (!inside.length) return <br key={a} />
          const starts = chunks.findIndex((c) => c.start === a)
          return <span key={a} className={`piece ${inside.length > 1 ? 'shared' : `tone${chunks.indexOf(inside[0]) % 2}`}`}>{starts >= 0 && <sup>{starts + 1}</sup>}{text.slice(a, b)}</span>
        })}
      </div>
      <figcaption>Numbers mark where a chunk starts. Hatched text belongs to two chunks. The search above uses {chosen.maxWords} words with {chosen.overlapSentences} repeated sentence.</figcaption>
    </figure>
  )
}
