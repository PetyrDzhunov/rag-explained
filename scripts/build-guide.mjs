/** Prints docs/guide.html, filled with the current results, to public/rag-explained-guide.pdf. */
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { chromium } from 'playwright'

const json = async (f) => JSON.parse(await readFile(f, 'utf8'))
const r = await json('public/data/results.json')
const corpus = await json('public/data/corpus.json')
const examples = await json('public/data/examples.json')
const pct = (x) => `${Math.round(x * 100)}%`
const n3 = (x) => x.toFixed(3)
const signed = (x) => (x >= 0 ? '+' : '−') + Math.abs(x).toFixed(3)
const NAMES = { keyword: 'Keyword (BM25)', vector: 'Vector', hybrid: 'Merged (RRF)', 'keyword+rerank': 'Keyword, re-ranked', 'vector+rerank': 'Vector, re-ranked', 'hybrid+rerank': 'Merged, re-ranked' }
const table = (set) => `<table><thead><tr><th>Pipeline</th><th>Hit@1</th><th>95% interval</th><th>Hit@5</th><th>MRR</th><th>nDCG@10</th></tr></thead><tbody>${Object.entries(r.test[set].pipelines).map(([k, v]) => `<tr${k === 'hybrid+rerank' ? ' class="hl"' : ''}><td>${NAMES[k]}</td><td>${pct(v.hit1.mean)}</td><td>${pct(v.hit1.low)} to ${pct(v.hit1.high)}</td><td>${pct(v.hit5.mean)}</td><td>${n3(v.mrr.mean)}</td><td>${n3(v.ndcg.mean)}</td></tr>`).join('')}</tbody></table>`
const gains = (set) => r.test[set].gain.map((g) => `<tr><td>${NAMES[g.from]} → ${NAMES[g.to]}</td><td>${signed(g.mrr)}</td><td>${signed(g.low)} to ${signed(g.high)}</td><td>${g.low > 0 ? 'Better' : g.high < 0 ? 'Worse' : 'Could be chance'}</td></tr>`).join('')
const kinds = Object.entries(r.test.own.byKind).map(([k, v]) => `<tr><td>${{ keyword: 'Names an exact term', paraphrase: 'Uses other words', concept: 'Asks why or how' }[k]}</td><td>${v.n}</td><td>${v.keyword.toFixed(2)}</td><td>${v.vector.toFixed(2)}</td><td>${v.hybrid.toFixed(2)}</td><td>${v['hybrid+rerank'].toFixed(2)}</td></tr>`).join('')
// The worked fusion example uses the first saved question and its winning passage.
const ex = examples[0]
const win = ex.reranked[0].id
const rank = (l) => ex[l].findIndex((h) => h.id === win) + 1
const [kw, vec, fus] = ['keyword', 'vector', 'fused'].map(rank)
const values = {
  articles: corpus.articles.length, chunks: corpus.chunks.length.toLocaleString('en'), dim: corpus.dim, kb: Math.round((corpus.dim * corpus.chunks.length) / 1024),
  maxWords: r.settings.chunking.maxWords, embedder: r.settings.embedder.split('/')[1], reranker: r.settings.reranker.split('/')[1],
  retrieve: r.settings.depth.retrieve, rerank: r.settings.depth.rerank, prompt: r.settings.depth.prompt,
  ownN: r.test.own.questions, squadN: r.test.squad.questions, squadChunks: r.test.squad.chunks.toLocaleString('en'), tuneOwn: r.settings.tuneQuestions.own, tuneSquad: r.settings.tuneQuestions.squad,
  allOwn: r.test.own.questions + r.settings.tuneQuestions.own,
  tableOwn: table('own'), tableSquad: table('squad'), gainsOwn: gains('own'), gainsSquad: gains('squad'), kinds,
  cosine: `about ${r.randomCosine.toFixed(1)}`, int8: pct(r.int8Overlap), kept: pct(r.refusal.keptAnswerable), refused: pct(r.refusal.refusedUnanswerable), refusedN: r.refusal.unanswerable, cutoff: r.refusal.threshold.toFixed(1),
  ownKw: pct(r.test.own.pipelines.keyword.hit1.mean), ownFull: pct(r.test.own.pipelines['hybrid+rerank'].hit1.mean), squadKw: pct(r.test.squad.pipelines.keyword.hit1.mean), squadFull: pct(r.test.squad.pipelines['hybrid+rerank'].hit1.mean),
  exQ: ex.question, exKw: kw, exVec: vec, exFus: fus, exTitle: corpus.articles[corpus.chunks[win][0]].title, exKwPts: (1 / (60 + kw)).toFixed(4), exVecPts: (1 / (60 + vec)).toFixed(4), exSum: (1 / (60 + kw) + 1 / (60 + vec)).toFixed(4),
  exAnswer: corpus.chunks[ex.best.id][3].slice(ex.best.start, ex.best.end),
}
if (!kw || !vec || !fus) throw new Error('The first saved question no longer fits the worked example')
const html = (await readFile('docs/guide.html', 'utf8')).replace(/\{\{(\w+)\}\}/g, (_, k) => { if (!(k in values)) throw new Error(`Unknown value ${k}`); return values[k] })
const fonts = await Promise.all([['Schibsted', 'schibsted-grotesk'], ['Source', 'source-serif-4']].map(async ([name, pkg]) => `@font-face{font-family:'${name}';font-weight:200 900;src:url(data:font/woff2;base64,${(await readFile(`node_modules/@fontsource-variable/${pkg}/files/${pkg}-latin-wght-normal.woff2`)).toString('base64')})}`))
const browser = await chromium.launch()
const page = await browser.newPage()
await page.setContent(html.replace('/*fonts*/', fonts.join('')))
await page.evaluate(() => document.fonts.ready)
await mkdir('public', { recursive: true })
await writeFile('public/rag-explained-guide.pdf', await page.pdf({ format: 'A4', printBackground: true, displayHeaderFooter: true, headerTemplate: '<span></span>', footerTemplate: '<div style="width:100%;font:8px sans-serif;color:#666;padding:0 18mm;text-align:right"><span class="pageNumber"></span></div>', margin: { top: '18mm', bottom: '18mm', left: '20mm', right: '20mm' }, tagged: true, outline: true }))
await browser.close()
