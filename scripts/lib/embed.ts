import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { loadEmbedder } from '../../src/core/models.ts'
import { EMBEDDERS } from '../../src/core/models-info.ts'
import type { Embedder } from '../../src/core/models.ts'

export type EmbedderName = keyof typeof EMBEDDERS
const loaded = new Map<EmbedderName, Promise<Embedder>>()
export const embedder = (name: EmbedderName) => {
  if (!loaded.has(name)) loaded.set(name, loadEmbedder(EMBEDDERS[name]))
  return loaded.get(name)!
}

/** Embeds passages, longest first so batches are evenly sized, and caches the result on disk. */
export async function embedAll(name: EmbedderName, texts: string[]): Promise<Float32Array[]> {
  const key = createHash('sha1').update(EMBEDDERS[name].id).update(JSON.stringify(texts)).digest('hex').slice(0, 16)
  const file = `.cache/${name}-${key}.f32`
  if (existsSync(file)) {
    const all = new Float32Array(new Uint8Array(readFileSync(file)).buffer)
    const dim = all.length / texts.length
    return texts.map((_, i) => all.slice(i * dim, (i + 1) * dim))
  }
  const model = await embedder(name)
  const order = texts.map((_, i) => i).sort((a, b) => texts[b].length - texts[a].length)
  const out: Float32Array[] = new Array(texts.length)
  for (let i = 0; i < order.length; i += 32) {
    const ids = order.slice(i, i + 32)
    const vs = await model.passages(ids.map((j) => texts[j]))
    ids.forEach((j, n) => { out[j] = vs[n] })
  }
  mkdirSync('.cache', { recursive: true })
  const flat = new Float32Array(out.length * out[0].length)
  out.forEach((v, i) => flat.set(v, i * v.length))
  writeFileSync(file, new Uint8Array(flat.buffer))
  return out
}
