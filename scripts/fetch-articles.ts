/**
 * Downloads the articles listed in data/sources.json at pinned commits and reduces them to prose.
 * Code samples, tables and page furniture are dropped: the demo searches explanations, not syntax.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import type { Article } from '../src/core/types.ts'

interface Source { repo: string; license: string; commit: string; prefix: string; project: string; titles?: Record<string, string>; files: string[] }

function clean(raw: string, rst: boolean): { title: string; paragraphs: string[] } {
  let t = raw.replace(/\r/g, '')
  const front = /^---\n([\s\S]*?)\n---\n/.exec(t)
  let title = front ? (/^title:\s*(.+)$/m.exec(front[1])?.[1] ?? '').replace(/^["']|["']$/g, '').trim() : ''
  if (front) t = t.slice(front[0].length)
  // In reStructuredText a line ending in "::" starts an indented literal block.
  if (rst) t = t.replace(/^(.*)::[ \t]*\n(?:[ \t]*\n)+(?:[ \t]+\S.*\n?|[ \t]*\n)+/gm, (all, lead: string) => (/^\s*\.\. /.test(lead) ? all : `${lead}${lead.trim() ? ':' : ''}\n\n`))
  // Printed output in Markdown: a run of lines indented by four spaces after a blank line, outside lists.
  else t = t.replace(/(?<=\n[ \t]*\n)(?: {4,}(?![-*+]|\d+[.)]).*\n)+/g, (block) => (/[[\]{}=]|\bINFO\b|%\|/.test(block) ? '\n' : block))
  t = t
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/^[ \t]*(```|~~~)[\s\S]*?^[ \t]*\1[ \t]*$/gm, '\n\n')
    .replace(/<(script|style|table|details|svg)\b[\s\S]*?<\/\1>/gi, '\n\n')
    // reStructuredText: headings underlined with symbols, then directives with their indented bodies.
    .replace(/^(\S.*)\n([=\-~^"*])\2{2,}[ \t]*$/gm, '# $1')
    .replace(/^[ \t]*\.\. (?!note|tip|warning|important)[^\n]*(?:\n(?:[ \t]+[^\n]*)?)*(?=\n\S|$)/gm, '\n')
    .replace(/^[ \t]*\.\. (?:note|tip|warning|important)::/gm, '\n')
    .replace(/:[a-z:]+:`~?([^`<]*?)(?:\s*<[^`]*>)?`/g, '$1').replace(/`([^`<]+?)\s*<[^`>]*>`_+/g, '$1').replace(/``/g, '`')
    .replace(/^[ \t]*\{:[^\n]*\}[ \t]*$/gm, '').replace(/\{:[^}]*\}/g, '')
    .replace(/\{%[\s\S]*?%\}/g, '').replace(/\{\{[\s\S]*?\}\}/g, '')
    .replace(/^[ \t]*\|.*$/gm, '')
    // Inline maths keeps its symbols; displayed formulas are dropped.
    .replace(/\$\$([^$\n]{1,60})\$\$/g, (_, m: string) => m.replace(/\\(?:text|mathrm|operatorname)\{([^}]*)\}/g, '$1').replace(/\\([a-z]+)/g, '$1').replace(/[{}]/g, ''))
    .replace(/\$\$[\s\S]*?\$\$/g, '\n\n')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\[([^\]]*)\]\((?:[^()]|\([^)]*\))*\)/g, '$1')
    .replace(/<\/?[a-zA-Z][^>\n]*>/g, '').replace(/\*\*|__(?=\S)|(?<=\S)__/g, '').replace(/`/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
  const h1 = /^#\s+(.+?)\s*(?:\{#.*\})?$/m.exec(t)
  if (!title && h1) title = h1[1]
  const paragraphs: string[] = []
  let heading = ''
  let intro = ''
  for (const block of t.split(/\n\s*\n|\n(?=#{1,6}\s)|(?<=^#{1,6}\s[^\n]*)\n/m)) {
    const line = block.trim()
    const h = /^#{1,6}\s+(.+?)\s*#*$/s.exec(line)
    if (h) { heading = h[1].replace(/\{#.*?\}/, '').replace(/\s+/g, ' ').trim(); intro = ''; continue }
    const isList = /^([-*+]|\d+[.)])\s/.test(line)
    let p = line.replace(/^\s*(?:[-*+]|\d+[.)])\s+/gm, '').replace(/^>\s?/gm, '')
    if (isList) p = p.split('\n').map((l) => l.trim()).join(' ')
    // Tables, printed objects and code that escaped its fence are not prose.
    if (/^[{[]|:-{2,}|\| *:|\bimport [A-Z]|'[a-z_]+': |[=(]\[|\bprint\(|\[(?:DEBUG|INFO)\]|\d%\||\b(?:DEBUG|INFO):/.test(p)) continue
    p = p.replace(/(?<![\w])_([^_\n]+)_(?!\w)/g, '$1').replace(/(\d)-{2,3}(\d)/g, '$1 to $2').replace(/\s*-{2,3}\s*/g, ', ').replace(/:{2,}/g, ':').replace(/\s+/g, ' ').trim()
    // A line ending in ":" introduces the list that follows; keep them together.
    if (/:$/.test(p) && p.split(' ').length < 45) { intro = intro ? `${intro} ${p}` : p; continue }
    if (intro) { p = `${intro} ${p}`; intro = '' }
    if (p.split(' ').length < 9 || !/[a-z]{3}/.test(p) || /^(:|toctree|import |from |pip )/.test(p)) continue
    if (/^(This (example|tutorial|guide) (uses|requires)|For more information|Before you begin|Introduced|See also)/i.test(p) && p.split(' ').length < 25) continue
    const sectionLead = heading && heading.toLowerCase() !== title.toLowerCase() ? `${heading}: ` : ''
    paragraphs.push(sectionLead + p)
    heading = ''
  }
  return { title: title.replace(/\s+/g, ' '), paragraphs }
}

const sources = JSON.parse(readFileSync('data/sources.json', 'utf8')) as Source[]
const articles: (Article & { url: string; project: string })[] = []
for (const s of sources) {
  const got = await Promise.all(s.files.map(async (file) => {
    const res = await fetch(`https://raw.githubusercontent.com/${s.repo}/${s.commit}/${file}`)
    if (!res.ok) throw new Error(`${s.repo}/${file}: HTTP ${res.status}`)
    const { title, paragraphs } = clean(await res.text(), file.endsWith('.rst'))
    const id = `${s.prefix}-${file.replace(/\.(md|rst)$/, '').replace(/^(site\/en|docs|examples)\//, '').replace(/\/(README|index)$/, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-/, '').toLowerCase()}`
    return { id, title: s.titles?.[file] ?? (title || id), text: paragraphs.join('\n\n'), project: s.project, url: `https://github.com/${s.repo}/blob/${s.commit}/${file}` }
  }))
  articles.push(...got.filter((a) => a.text.length > 300))
}
if (new Set(articles.map((a) => a.id)).size !== articles.length) throw new Error('Duplicate article ids')
writeFileSync('data/articles.json', JSON.stringify(articles, null, 1))
for (const a of articles) console.log(a.id, '|', a.title, '|', a.text.split('\n\n').length, 'paras', a.text.split(/\s+/).length, 'words')
