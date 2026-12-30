import { useCallback, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import type { Trace } from './core/types.ts'
import { loadCorpus, loadExamples, loadResults } from './data.ts'
import type { Corpus, Example, Results } from './data.ts'
import { Chunking } from './figures/Chunking.tsx'
import { EmbeddingMap } from './figures/EmbeddingMap.tsx'
import { Fusion } from './figures/Fusion.tsx'
import { MetricsLab } from './figures/MetricsLab.tsx'
import { TwoEncoders } from './figures/TwoEncoders.tsx'
import { Playground } from './ui/Playground.tsx'
import { Refusal, ResultsView } from './ui/ResultsView.tsx'
import { SystemDesign } from './ui/SystemDesign.tsx'
import { useEngine } from './useEngine.ts'

const REPO = 'https://github.com/PetyrDzhunov/rag-explained'

export function App() {
  const [data, setData] = useState<{ corpus: Corpus; examples: Example[]; results: Results } | null>(null)
  const [error, setError] = useState('')
  const load = useCallback(() => {
    setError('')
    Promise.all([loadCorpus(), loadExamples(), loadResults()]).then(([corpus, examples, results]) => setData({ corpus, examples, results }), (e: Error) => setError(e.message))
  }, [])
  useEffect(load, [load])
  return (
    <>
      <header className="top">
        <a href="#top" className="brand">RAG, explained by running it</a>
        <nav aria-label="Sections"><a href="#try">Try it</a><a href="#how">How it works</a><a href="#results">Results</a><a href="#design">Design</a><a href={REPO}>Code</a></nav>
      </header>
      <main id="top">
        <div className="hero">
          <h1>Ask a question. See how the answer is found.</h1>
          <p>Language models make things up when they don’t know. Retrieval-augmented generation (RAG) looks up the right passages first and has the model answer from those. This page runs that search in your browser, on documentation about AI search, and shows you every step.</p>
        </div>
        {error ? <p className="status error" role="alert">The demo data did not load: {error}. <button type="button" onClick={load}>Try again</button></p> : data ? <Page {...data} /> : <p className="status" role="status">Loading the passages…</p>}
      </main>
      <footer><p>Built by Petar Dzhunov with Claude. <a href={REPO}>Source code</a> · <a href="rag-explained-guide.pdf">PDF guide</a></p><p>Articles: OpenSearch, Milvus and Sentence Transformers documentation, Apache 2.0. Benchmark: SQuAD 1.1, CC BY-SA 4.0.</p></footer>
    </>
  )
}

function Page({ corpus, examples, results }: { corpus: Corpus; examples: Example[]; results: Results }) {
  const [trace, setTrace] = useState<Trace>(examples[0])
  const [relevant, setRelevant] = useState<number[] | null>(examples[0].relevant)
  const [selected, setSelected] = useState(examples[0].reranked[0].id)
  const [dot, setDot] = useState(examples[0].reranked[0].id)
  const pick = (id: number) => { setSelected(id); setDot(id) }
  const { status, ask, cancel } = useEngine((t, finished) => {
    setTrace(t)
    const first = t.reranked[0] ?? t.fused[0] ?? t.keyword[0]
    if (first && (finished || t.fused.length > 0)) pick(first.id)
  })
  const { depth, chunking } = results.settings
  const own = results.test.own
  const full = trace.fused.length > 0

  return (
    <>
      <section id="try">
        <Playground corpus={corpus} examples={examples} results={results} trace={trace} relevant={relevant} status={status} selected={selected} onSelect={pick}
          onAsk={(q) => { setRelevant(null); ask(q) }}
          onExample={(e) => { cancel(); setTrace(e); setRelevant(e.relevant); pick(e.reranked[0].id) }} />
      </section>

      <section id="how">
        <h2>How it works, step by step</h2>
        <Step title="Cut the articles into chunks" text={<>
          <p>A search result should be a passage, not a 20-page document. Chunk size is a trade-off. In a long chunk several ideas blur together. In a short one, “it doubles the speed” loses what “it” was.</p>
          <p>We keep whole sentences, never cross a paragraph, and repeat a sentence between neighbours so that a fact on the border survives. We also tried putting the article’s title in front of each chunk, a common trick. It didn’t help on our tuning questions, so we left it out.</p></>}>
          <Chunking text={corpus.sample} chosen={chunking} />
        </Step>
        <Step title="Turn meaning into numbers" text={<>
          <p>An embedding model reads a passage and returns {corpus.vectors.dim} numbers: its position in a space of meaning. It learned from many pairs of matching texts to place similar meanings close together.</p>
          <p>To search, we embed the question too and take the passages whose direction is closest, called cosine similarity. Even unrelated passages score around {results.randomCosine.toFixed(1)} here, so the order counts, not the number. Each number is stored in one byte instead of four. That makes the index four times smaller and keeps {Math.round(results.int8Overlap * 100)}% of the ten nearest neighbours.</p></>}>
          <EmbeddingMap corpus={corpus} selected={dot} onSelect={setDot} />
        </Step>
        <Step title="Search by words as well" text={<>
          <p>Embeddings are weak at exact names. For <code>nprobe</code> or an error code, you want the literal word. BM25 is the classic formula for that, and it has three ideas:</p>
          <ul><li>A rare word says more than a common one.</li><li>The tenth repeat of a word adds much less than the first.</li><li>A match in a short passage counts more than in a long one.</li></ul>
          <p>The “Words it shares” bars in the demo above show each word’s share of the score.</p></>}>
          {full && <Fusion corpus={corpus} trace={trace} />}
          <p className="after-fig"><b>Merging the two lists.</b> A BM25 score of 14 and a cosine of 0.7 can’t be added. Reciprocal rank fusion ignores the scores and uses positions: a passage earns 1 ÷ (k + its place) from each list. The chart shows that sum.</p>
        </Step>
        <Step title="Read the shortlist again" text={<>
          <p>Both searches are fast because they never read the question and a passage together. A cross-encoder does, which makes it more accurate and far slower. So the cheap searches choose {depth.rerank} candidates and the careful model puts them in order.</p>
          <p>It cannot rescue a passage that missed the shortlist. That is why recall matters in the first stage and precision in the second.</p></>}>
          <TwoEncoders corpus={corpus} trace={trace} />
        </Step>
        <Step title="Write the answer from the sources" text={<>
          <p>The best {depth.prompt} passages go into a prompt that tells the model to use only them and to cite each one. Open “The exact prompt” in the demo to read it.</p>
          <p>Sometimes the articles hold no answer. Then the best score is low, and the system should say so. We picked the cut-off on separate questions and tested it with questions about unrelated topics.</p></>}>
          <Refusal results={results} />
        </Step>
        <Step title="Measure it" text={<>
          <p>A few good-looking answers prove nothing. We need questions where the right passage is already known, and a number for how high the system ranks it.</p></>}>
          <MetricsLab />
        </Step>
      </section>

      <section id="results">
        <h2>What each stage is worth</h2>
        <p className="lead">On {own.questions} test questions, the right passage came first {Math.round(own.pipelines.keyword.hit1.mean * 100)}% of the time with keyword search, {Math.round(own.pipelines.vector.hit1.mean * 100)}% with vector search, and {Math.round(own.pipelines['hybrid+rerank'].hit1.mean * 100)}% with the full pipeline.</p>
        <ResultsView results={results} />
      </section>

      <section id="design"><SystemDesign corpus={corpus} results={results} /></section>
    </>
  )
}

function Step({ title, text, children }: { title: string; text: ReactNode; children: ReactNode }) {
  return <article className="step"><div className="step-text"><h3>{title}</h3>{text}</div><div className="step-fig">{children}</div></article>
}
