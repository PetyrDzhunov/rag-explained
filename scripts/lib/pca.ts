/** First two principal components by power iteration, scaled to 0..1000. Good enough to draw a map. */
export function project2d(vectors: ArrayLike<number>[]): [number, number][] {
  const dim = vectors[0].length
  const mean = new Float64Array(dim)
  for (const v of vectors) for (let j = 0; j < dim; j++) mean[j] += v[j] / vectors.length
  const rows = vectors.map((v) => Float64Array.from({ length: dim }, (_, j) => v[j] - mean[j]))
  const axes: Float64Array[] = []
  for (let a = 0; a < 2; a++) {
    let axis = Float64Array.from({ length: dim }, (_, j) => Math.sin(j * 12.9898 + a))
    for (let it = 0; it < 60; it++) {
      const next = new Float64Array(dim)
      for (const r of rows) { let d = 0; for (let j = 0; j < dim; j++) d += r[j] * axis[j]; for (let j = 0; j < dim; j++) next[j] += d * r[j] }
      for (const prev of axes) { let d = 0; for (let j = 0; j < dim; j++) d += next[j] * prev[j]; for (let j = 0; j < dim; j++) next[j] -= d * prev[j] }
      const n = Math.hypot(...next)
      axis = next.map((x) => x / n)
    }
    axes.push(axis)
  }
  const pts = rows.map((r) => axes.map((axis) => { let d = 0; for (let j = 0; j < dim; j++) d += r[j] * axis[j]; return d }))
  const scale = [0, 1].map((k) => { const xs = pts.map((p) => p[k]); const lo = Math.min(...xs); return [lo, Math.max(...xs) - lo] })
  return pts.map((p) => [0, 1].map((k) => Math.round(((p[k] - scale[k][0]) / scale[k][1]) * 1000)) as [number, number])
}
