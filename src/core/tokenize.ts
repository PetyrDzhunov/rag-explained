/**
 * Words that appear in almost every passage. They carry little information about
 * what a passage is about, so keyword search drops them.
 */
const STOP = new Set(('a an and are as at be been by did do does for from had has have he her his how i in into is it its ' +
  'of on or she that the their them there these they this to was were what when where which who whom whose why will with would you your').split(' '))

/** Lowercase, strip accents, split on anything that is not a letter or digit. */
export function words(text: string): string[] {
  return text.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '').match(/[\p{L}\p{N}]+/gu) ?? []
}

/** A deliberately tiny stemmer: folds plurals only, so "engines" matches "engine". */
export function stem(word: string): string {
  if (/^(?:api|cpu|gpu|tpu|cache)s$/.test(word)) return word.slice(0, -1)
  if (word.length < 4 || !word.endsWith('s') || /(ss|us|is)$/.test(word)) return word
  if (word.endsWith('ies') && word.length > 4) return word.slice(0, -3) + 'y'
  if (/(ches|shes|xes|sses)$/.test(word)) return word.slice(0, -2)
  return word.slice(0, -1)
}

/** Text to search terms, used identically for passages and for questions. */
export function terms(text: string): string[] {
  return words(text).filter((w) => !STOP.has(w)).map(stem)
}
