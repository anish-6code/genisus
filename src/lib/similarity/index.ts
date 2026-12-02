/**
 * Public surface of the similarity engine.
 *
 * Deliberately framework-free and dependency-free: everything here is pure
 * TypeScript, so it runs in a Next.js route handler, in a Node script, and in
 * Vitest without any setup. Member 2 can also import these helpers directly if
 * the admin dashboard ever wants to highlight shared terms client-side.
 */

export {
  charNgrams,
  clamp01,
  descriptionSimilarity,
  dice,
  editSimilarity,
  intersectionSize,
  jaccard,
  levenshtein,
  overlapCoefficient,
  round,
  titleSimilarity,
  tokenize,
  tokenizeRaw,
  tokenSet,
  tokenSetRatio,
  trigramSimilarity,
  wordBigrams,
} from "./metrics";

export {
  basicNormalize,
  canonicalizeAssetTerms,
  canonicalizeFloors,
  canonicalizeLocationTerms,
  fixSpelling,
  isNoiseToken,
  normalizeForClassification,
  normalizeForSimilarity,
  replaceWholePhrase,
  stem,
  STOPWORDS,
} from "./normalize";

export {
  buildIndex,
  cosine,
  tfidfSimilarity,
  topSharedTerms,
  vectorize,
  type TfIdfIndex,
} from "./tfidf";

export {
  describeLocationMatch,
  locationBucket,
  locationSimilarity,
  parseLocation,
  type ParsedLocation,
} from "./location";

export { extractAssets, assetOverlap } from "./assets";
