/**
 * Corpus-aware similarity.
 *
 * Plain word overlap over-scores pairs that share only boilerplate. On a
 * complaint portal almost every report contains "not working", "broken" or
 * "block", so those words carry close to zero information. TF-IDF measures how
 * *surprising* a shared word is: two reports that both say "oscilloscope" are
 * far more likely to be the same problem than two that both say "not working".
 *
 * The corpus is the set of candidate issues in the current request, which is
 * small (tens to low hundreds), so building the index per request is cheap and
 * avoids any persistent state to keep in sync.
 */

import { clamp01, tokenize } from "./metrics";

export interface TfIdfIndex {
  /** token -> inverse document frequency */
  idf: Map<string, number>;
  documentCount: number;
}

/**
 * Build an IDF table from a corpus of documents.
 * Uses smoothed IDF: ln(1 + N / (1 + df)), which stays positive even for a
 * token present in every document and avoids a divide-by-zero on unseen ones.
 */
export function buildIndex(documents: string[]): TfIdfIndex {
  const df = new Map<string, number>();
  for (const doc of documents) {
    for (const token of new Set(tokenize(doc))) {
      df.set(token, (df.get(token) ?? 0) + 1);
    }
  }
  const n = documents.length;
  const idf = new Map<string, number>();
  for (const [token, count] of df) {
    idf.set(token, Math.log(1 + n / (1 + count)));
  }
  return { idf, documentCount: n };
}

/** Default IDF for a token the corpus never saw: treat it as highly specific. */
function idfFor(index: TfIdfIndex, token: string): number {
  return index.idf.get(token) ?? Math.log(1 + index.documentCount + 1);
}

/** Build an L2-normalised sparse TF-IDF vector for one document. */
export function vectorize(text: string, index: TfIdfIndex): Map<string, number> {
  const tokens = tokenize(text);
  if (tokens.length === 0) return new Map();

  const tf = new Map<string, number>();
  for (const token of tokens) tf.set(token, (tf.get(token) ?? 0) + 1);

  const vec = new Map<string, number>();
  let norm = 0;
  for (const [token, count] of tf) {
    // Sub-linear term frequency: the tenth mention of "water" adds little.
    const weight = (1 + Math.log(count)) * idfFor(index, token);
    vec.set(token, weight);
    norm += weight * weight;
  }

  norm = Math.sqrt(norm);
  if (norm === 0) return vec;
  for (const [token, weight] of vec) vec.set(token, weight / norm);
  return vec;
}

/** Cosine similarity of two L2-normalised sparse vectors. */
export function cosine(a: Map<string, number>, b: Map<string, number>): number {
  if (a.size === 0 || b.size === 0) return 0;
  const [small, large] = a.size <= b.size ? [a, b] : [b, a];
  let dot = 0;
  for (const [token, weight] of small) {
    const other = large.get(token);
    if (other !== undefined) dot += weight * other;
  }
  return clamp01(dot);
}

/** Convenience: TF-IDF cosine of two documents against a shared index. */
export function tfidfSimilarity(
  a: string,
  b: string,
  index: TfIdfIndex,
): number {
  return cosine(vectorize(a, index), vectorize(b, index));
}

/**
 * The tokens that contributed most to the similarity of two documents.
 * Surfaced in the admin UI as "both reports mention: water dispenser, library"
 * so the duplicate suggestion is self-evidently reasonable.
 */
export function topSharedTerms(
  a: string,
  b: string,
  index: TfIdfIndex,
  limit = 6,
): string[] {
  const va = vectorize(a, index);
  const vb = vectorize(b, index);
  const shared: Array<{ token: string; weight: number }> = [];
  for (const [token, weight] of va) {
    const other = vb.get(token);
    if (other !== undefined) shared.push({ token, weight: weight * other });
  }
  return shared
    .sort((x, y) => y.weight - x.weight)
    .slice(0, limit)
    .map((s) => s.token);
}
