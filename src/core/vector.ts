import type { Hit } from './types.ts'

export function dot(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let s = 0
  for (let i = 0; i < a.length; i++) s += a[i] * b[i]
  return s
}

export function cosine(a: ArrayLike<number>, b: ArrayLike<number>): number {
  const n = Math.sqrt(dot(a, a) * dot(b, b))
  return n === 0 ? 0 : dot(a, b) / n
}

/**
 * Exact nearest-neighbour search over int8 vectors.
 *
 * Embeddings are unit length, so every component is in [-1, 1] and `round(x · 127)` keeps the
 * direction almost unchanged at a quarter of the size. Scores are true cosines, because the
 * quantised length of each row is divided out.
 */
export class VectorIndex {
  readonly dim: number
  readonly data: Int8Array
  readonly size: number
  private norms: Float32Array

  constructor(data: Int8Array, dim: number) {
    if (data.length % dim !== 0) throw new Error(`Index holds ${data.length} bytes, which is not a multiple of ${dim}`)
    this.data = data
    this.dim = dim
    this.size = data.length / dim
    this.norms = new Float32Array(this.size)
    for (let i = 0; i < this.size; i++) {
      const row = this.row(i)
      this.norms[i] = Math.sqrt(dot(row, row)) || 1
    }
  }

  static fromFloats(vectors: ArrayLike<number>[]): VectorIndex {
    const dim = vectors[0]?.length ?? 1
    const data = new Int8Array(vectors.length * dim)
    vectors.forEach((v, i) => { for (let j = 0; j < dim; j++) data[i * dim + j] = Math.round(Math.max(-1, Math.min(1, v[j])) * 127) })
    return new VectorIndex(data, dim)
  }

  row(id: number): Int8Array { return this.data.subarray(id * this.dim, (id + 1) * this.dim) }

  similarity(query: ArrayLike<number>, id: number): number {
    return dot(query, this.row(id)) / (this.norms[id] * (Math.sqrt(dot(query, query)) || 1))
  }

  search(query: ArrayLike<number>, k: number): Hit[] {
    if (query.length !== this.dim) throw new Error(`Query has ${query.length} dimensions, index has ${this.dim}`)
    const hits: Hit[] = []
    for (let id = 0; id < this.size; id++) hits.push({ id, score: this.similarity(query, id) })
    return hits.sort((a, b) => b.score - a.score || a.id - b.id).slice(0, k)
  }
}
