import type { Article, Chunk, Span } from './types.ts'

export interface ChunkOptions {
  /** Upper limit on words per chunk. A single sentence longer than this stays whole. */
  maxWords: number
  /** Sentences repeated from the end of the previous chunk, so a fact split across a border survives. */
  overlapSentences: number
}

export const DEFAULT_CHUNKING: ChunkOptions = { maxWords: 120, overlapSentences: 1 }

const countWords = (s: string) => s.match(/\S+/g)?.length ?? 0

/** Sentence spans. Paragraph breaks always end a sentence; common abbreviations and initials do not. */
export function sentences(text: string): Span[] {
  const spans: Span[] = []
  let start = 0
  const push = (end: number) => {
    let s = start
    let e = end
    while (s < e && /\s/.test(text[s])) s++
    while (e > s && /\s/.test(text[e - 1])) e--
    if (e > s) spans.push({ start: s, end: e })
    start = end
  }
  const boundary = /\n{2,}|[.!?]["”’)\]]*\s+(?=["“‘([]*[\p{Lu}\p{N}])/gu
  for (const m of text.matchAll(boundary)) {
    const end = m.index + m[0].length
    if (!m[0].includes('\n\n')) {
      const before = text.slice(Math.max(start, m.index - 12), m.index)
      if (m[0][0] === '.' && /(?:^|[\s(])(?:(?:\p{Lu}\.)*\p{Lu}|al|[ap]\.m|Mr|Mrs|Ms|Dr|St|Jr|Sr|No|vs|c|ca|approx|e\.g|i\.e|U\.S|Prof|Gen|Lt|Col)$/u.test(before)) continue
    }
    push(end)
  }
  push(text.length)
  return spans
}

/**
 * Pack whole sentences into chunks of at most `maxWords`.
 * Chunks never cross a paragraph, because a paragraph break is the author saying "new idea".
 */
export function chunkArticle(article: Article, options: ChunkOptions, firstId = 0): Chunk[] {
  const { maxWords, overlapSentences } = options
  const out: Chunk[] = []
  let cursor = 0
  for (const paragraph of article.text.split('\n\n')) {
    const base = cursor
    cursor += paragraph.length + 2
    const sents = sentences(paragraph)
    const sizes = sents.map((s) => countWords(paragraph.slice(s.start, s.end)))
    let i = 0
    while (i < sents.length) {
      let j = i
      let size = 0
      while (j < sents.length && (j === i || size + sizes[j] <= maxWords)) size += sizes[j++]
      const start = sents[i].start
      const end = sents[j - 1].end
      out.push({ id: firstId + out.length, article: article.id, title: article.title, text: paragraph.slice(start, end), start: base + start, end: base + end })
      if (j >= sents.length) break
      // Step back for overlap, but only if the next chunk will still reach a new sentence.
      let next = j
      let carried = 0
      while (next > i + 1 && j - next < overlapSentences && carried + sizes[next - 1] + sizes[j] <= maxWords) carried += sizes[--next]
      i = next
    }
  }
  return out
}

export function chunkCorpus(articles: Article[], options: ChunkOptions): Chunk[] {
  const all: Chunk[] = []
  for (const a of articles) all.push(...chunkArticle(a, options, all.length))
  return all
}

/**
 * What we actually index. Putting the article title in front is a common trick to restore lost context.
 * On our tuning questions it did not help, so only the passage itself is indexed.
 */
export const indexText = (c: Pick<Chunk, 'text'>) => c.text
export const withTitle = (c: Pick<Chunk, 'title' | 'text'>) => `${c.title}. ${c.text}`
