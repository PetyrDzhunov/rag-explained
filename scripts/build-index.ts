/**
 * Builds everything the page downloads: chunks, int8 vectors and a 2-D map.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { DEFAULT_CHUNKING, chunkCorpus, indexText } from '../src/core/chunk.ts'
import { project2d } from './lib/pca.ts'
import { embedAll } from './lib/embed.ts'
import { VectorIndex } from '../src/core/vector.ts'
import type { Article } from '../src/core/types.ts'
import { SHIPPED_EMBEDDER } from '../src/core/models-info.ts'

type Source = Article & { url: string; project: string }
const articles = JSON.parse(readFileSync('data/articles.json', 'utf8')) as Source[]
const chunks = chunkCorpus(articles, DEFAULT_CHUNKING)
const vectors = await embedAll(SHIPPED_EMBEDDER, chunks.map(indexText))
const index = VectorIndex.fromFloats(vectors)

writeFileSync('public/data/vectors.bin', index.data)
writeFileSync('public/data/corpus.json', JSON.stringify({
  dim: index.dim,
  chunking: DEFAULT_CHUNKING,
  // One passage of raw text for the chunking figure.
  sample: articles.find((a) => a.title === 'Embedding Overview')!.text.split('\n\n').slice(0, 4).join('\n\n'),
  articles: articles.map(({ id, title, url, project }) => ({ id, title, url, project })),
  // Compact rows: article index, start, end, text, map x, map y.
  chunks: project2d(vectors).map(([x, y], i) => [articles.findIndex((a) => a.id === chunks[i].article), chunks[i].start, chunks[i].end, chunks[i].text, x, y]),
}))
console.log(`${chunks.length} chunks, ${index.dim} dimensions, ${(index.data.length / 1024).toFixed(0)} kB of vectors`)
