/**
 * Pure string- and set-similarity metrics.
 *
 * No AI, no network, no state. Every function is deterministic and in the
 * 0..1 range, which is what makes the duplicate detector testable and what
 * keeps CampusFix working when the LLM API is unreachable.
 *
 * We combine several metrics rather than trusting one, because each fails in a
 * different way:
 *   - Jaccard ignores word order but is blind to near-misses ("fan"/"fans").
 *   - Trigram Dice catches typos but is fooled by shared boilerplate.
 *   - Token-set ratio handles one report being much longer than the other.
 *   - TF-IDF cosine down-weights words every report contains ("not working").
 */

import { isNoiseToken, normalizeForSimilarity, stem } from "./normalize";

/* ----------------------------------------------------------------------------
 * Tokenisation
 * ------------------------------------------------------------------------- */

/** Split normalised text into meaningful, stemmed tokens. */
export function tokenize(text: string): string[] {
  return normalizeForSimilarity(text)
    .split(" ")
    .filter((t) => t.length > 0 && !isNoiseToken(t))
    .map(stem);
}

/** Tokenise without stemming - used where exact surface form matters. */
export function tokenizeRaw(text: string): string[] {
  return normalizeForSimilarity(text)
    .split(" ")
    .filter((t) => t.length > 0 && !isNoiseToken(t));
}

/** Unique tokens, order discarded. */
export function tokenSet(text: string): Set<string> {
  return new Set(tokenize(text));
}

/** Character n-grams of the normalised string, for typo tolerance. */
export function charNgrams(text: string, n = 3): Set<string> {
  const padded = ` ${normalizeForSimilarity(text)} `;
  const grams = new Set<string>();
  for (let i = 0; i + n <= padded.length; i++) {
    grams.add(padded.slice(i, i + n));
  }
  return grams;
}

/** Word bigrams - catches phrase-level agreement that unigrams miss. */
export function wordBigrams(text: string): Set<string> {
  const tokens = tokenize(text);
  const grams = new Set<string>();
  for (let i = 0; i + 1 < tokens.length; i++) {
    grams.add(`${tokens[i]} ${tokens[i + 1]}`);
  }
  return grams;
}

/* ----------------------------------------------------------------------------
 * Set metrics
 * ------------------------------------------------------------------------- */

export function intersectionSize<T>(a: Set<T>, b: Set<T>): number {
  const [small, large] = a.size <= b.size ? [a, b] : [b, a];
  let n = 0;
  for (const item of small) if (large.has(item)) n++;
  return n;
}

/** |A n B| / |A u B|. Zero when both are empty. */
export function jaccard<T>(a: Set<T>, b: Set<T>): number {
  if (a.size === 0 && b.size === 0) return 0;
  const inter = intersectionSize(a, b);
  const union = a.size + b.size - inter;
  return union === 0 ? 0 : inter / union;
}

/** 2|A n B| / (|A| + |B|). More forgiving than Jaccard on size mismatch. */
export function dice<T>(a: Set<T>, b: Set<T>): number {
  if (a.size === 0 && b.size === 0) return 0;
  return (2 * intersectionSize(a, b)) / (a.size + b.size);
}

/**
 * |A n B| / min(|A|, |B|) - asymmetric containment.
 * This is the metric that handles "water cooler leaking" (3 tokens) against a
 * paragraph-long report about the same cooler: the short report is almost
 * wholly contained in the long one, which Jaccard would score near 0.2.
 */
export function overlapCoefficient<T>(a: Set<T>, b: Set<T>): number {
  if (a.size === 0 || b.size === 0) return 0;
  return intersectionSize(a, b) / Math.min(a.size, b.size);
}

/* ----------------------------------------------------------------------------
 * Edit distance
 * ------------------------------------------------------------------------- */

/** Levenshtein distance with a rolling two-row buffer. */
export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;

  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  let curr = new Array<number>(b.length + 1).fill(0);

  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= b.length; j++) {
      const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
      curr[j] = Math.min(
        (curr[j - 1] ?? 0) + 1,
        (prev[j] ?? 0) + 1,
        (prev[j - 1] ?? 0) + cost,
      );
    }
    [prev, curr] = [curr, prev];
  }
  return prev[b.length] ?? 0;
}

/** 1 - normalised Levenshtein distance. */
export function editSimilarity(a: string, b: string): number {
  const maxLen = Math.max(a.length, b.length);
  if (maxLen === 0) return 0;
  return 1 - levenshtein(a, b) / maxLen;
}

/* ----------------------------------------------------------------------------
 * Composite metrics
 * ------------------------------------------------------------------------- */

/** Trigram Dice coefficient - the workhorse typo-tolerant metric. */
export function trigramSimilarity(a: string, b: string): number {
  return dice(charNgrams(a, 3), charNgrams(b, 3));
}

/**
 * Token-set ratio, in the spirit of fuzzy string matching: compare the sorted
 * intersection against each full token set and keep the best result. Robust to
 * both word order and length asymmetry.
 */
export function tokenSetRatio(a: string, b: string): number {
  const setA = tokenSet(a);
  const setB = tokenSet(b);
  if (setA.size === 0 || setB.size === 0) return 0;

  const inter = [...setA].filter((t) => setB.has(t)).sort();
  const onlyA = [...setA].filter((t) => !setB.has(t)).sort();
  const onlyB = [...setB].filter((t) => !setA.has(t)).sort();

  const s0 = inter.join(" ");
  const s1 = [...inter, ...onlyA].join(" ");
  const s2 = [...inter, ...onlyB].join(" ");

  return Math.max(
    editSimilarity(s0, s1),
    editSimilarity(s0, s2),
    editSimilarity(s1, s2),
  );
}

/**
 * Title similarity: a blend tuned for short strings, where a single wrong word
 * is a large fraction of the text. Trigrams carry most of the weight because
 * titles are where typos hurt most.
 */
export function titleSimilarity(a: string, b: string): number {
  const tri = trigramSimilarity(a, b);
  const tokens = overlapCoefficient(tokenSet(a), tokenSet(b));
  const bigrams = dice(wordBigrams(a), wordBigrams(b));
  return clamp01(0.45 * tri + 0.35 * tokens + 0.2 * bigrams);
}

/**
 * Description similarity: token-level agreement leads, since descriptions are
 * long enough for word overlap to be meaningful, and containment handles the
 * common case of one terse report and one detailed one.
 */
export function descriptionSimilarity(a: string, b: string): number {
  const setA = tokenSet(a);
  const setB = tokenSet(b);
  const j = jaccard(setA, setB);
  const containment = overlapCoefficient(setA, setB);
  const bigrams = dice(wordBigrams(a), wordBigrams(b));
  const tri = trigramSimilarity(a, b);
  return clamp01(0.3 * j + 0.3 * containment + 0.25 * bigrams + 0.15 * tri);
}

/** Clamp any number into 0..1, mapping NaN to 0. */
export function clamp01(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return n < 0 ? 0 : n > 1 ? 1 : n;
}

/** Round to a fixed number of decimals for stable payloads and snapshots. */
export function round(n: number, decimals = 3): number {
  const f = 10 ** decimals;
  return Math.round(n * f) / f;
}
