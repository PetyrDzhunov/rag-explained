import type { Corpus, Results } from '../data.ts'

export function SystemDesign({ corpus, results }: { corpus: Corpus; results: Results }) {
  const s = results.settings
  const Node = ({ t, d, c }: { t: string; d: string; c?: string }) => <li style={{ '--c': c ?? 'var(--line-2)' } as React.CSSProperties}><b>{t}</b><span>{d}</span></li>
  return (
    <>
      <h2>System design</h2>
      <p className="lead">Everything slow happens once, ahead of time. Everything else runs on the visitor’s device, so there is no server to pay for, no key to leak, and questions stay private.</p>
      <div className="lanes">
        <div className="lane"><h3>Once, before publishing</h3><ol>
          <Node t="Collect" d={`${corpus.articles.size} articles, pinned to exact versions`} />
          <Node t="Clean and chunk" d={`${corpus.chunks.length.toLocaleString('en')} passages, up to ${s.chunking.maxWords} words`} />
          <Node t="Embed" d={s.embedder.split('/')[1]} c="var(--vector)" />
          <Node t="Compress" d={`${Math.round(corpus.vectors.data.length / 1024)} kB of vectors`} c="var(--vector)" />
          <Node t="Evaluate" d="Writes the numbers on this page" />
        </ol></div>
        <div className="lane"><h3>For every question, in your browser</h3><ol>
          <Node t="Keyword search" d="BM25, top 50" c="var(--keyword)" />
          <Node t="Vector search" d="Exact cosine, top 50" c="var(--vector)" />
          <Node t="Merge" d="Reciprocal rank fusion" c="var(--fused)" />
          <Node t="Re-rank" d={`${s.reranker.split('/')[1]}, best ${s.depth.rerank}`} c="var(--rerank)" />
          <Node t="Answer" d={`Quote, or a prompt with ${s.depth.prompt} passages`} />
        </ol></div>
      </div>
      <p className="note">The evaluation and the page import the same search code, so the numbers describe what you are using, not a separate notebook.</p>

      <h3>Choices, and what we gave up</h3>
      <div className="table-wrap"><table className="decisions">
        <thead><tr><th>We chose</th><th>Instead of</th><th>Because</th><th>The cost</th></tr></thead>
        <tbody>
          <tr><td>Models in the browser</td><td>A server with an API</td><td>Free to run, private, never asleep</td><td>A first download, and small models only</td></tr>
          <tr><td>Comparing every vector</td><td>An approximate index such as HNSW</td><td>At this size it takes milliseconds and never misses a neighbour</td><td>Time grows with every passage</td></tr>
          <tr><td>Our own BM25, fusion and metrics</td><td>LangChain or LlamaIndex</td><td>Each idea is a page of code you can read and test</td><td>No ready-made connectors</td></tr>
          <tr><td>Merging by rank</td><td>Weighted scores</td><td>One setting, and no scale to calibrate</td><td>A very confident score gets no extra credit</td></tr>
          <tr><td>Quoting a sentence by default</td><td>Always calling a language model</td><td>Works for everyone, without a key, and cannot invent</td><td>Can’t combine two passages into one answer</td></tr>
        </tbody>
      </table></div>

      <h3>What would change with a million documents</h3>
      <ul className="scale">
        <li><b>Search moves to a server.</b> A vector database with an approximate index, next to a keyword engine such as OpenSearch.</li>
        <li><b>Indexing becomes a queue.</b> Only changed documents are embedded again, and the model version is stored with each vector.</li>
        <li><b>Access rules apply before ranking.</b> Filter by permission inside the search, never after it.</li>
        <li><b>Evaluation runs on every change,</b> with questions sampled from real use.</li>
      </ul>

      <h3>Known limits</h3>
      <ul className="scale">
        <li>Our own questions were written by a model from the same articles, and similar passages may be right without being labelled. Real scores may be higher or lower.</li>
        <li>We measure finding the passage. We do not measure the wording of answers Claude writes.</li>
        <li>The models know English only.</li>
      </ul>
    </>
  )
}
