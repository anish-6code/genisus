/**
 * Text normalisation for CampusFix.
 *
 * Duplicate detection lives or dies here. Two students describing the same
 * leaking cooler will not use the same words, the same spelling or the same
 * casing: "Water cooler leaking near main library", "water-cooler leeking at
 * centrl library 2nd flr". Normalisation collapses that variation *before* any
 * similarity metric runs, so the metrics only have to handle real differences.
 */

import {
  ASSET_SYNONYMS,
  FAULT_SYNONYMS,
  FLOOR_SYNONYMS,
  LOCATION_SYNONYMS,
} from "@/lib/ai/taxonomy";

/**
 * Common Indian-campus spellings and typos mapped to a canonical form.
 * Deliberately small and hand-picked: a large fuzzy dictionary would start
 * merging genuinely different words.
 */
const SPELLING_FIXES: Record<string, string> = {
  leeking: "leaking",
  leaking: "leaking",
  lekage: "leakage",
  leakege: "leakage",
  wifii: "wifi",
  wify: "wifi",
  wifi: "wifi",
  wiffi: "wifi",
  internett: "internet",
  intenet: "internet",
  elecrtical: "electrical",
  electical: "electrical",
  eletrical: "electrical",
  swich: "switch",
  swtich: "switch",
  bulp: "bulb",
  tubelight: "tube light",
  tubelite: "tube light",
  fann: "fan",
  windo: "window",
  windw: "window",
  celing: "ceiling",
  ceilling: "ceiling",
  washrom: "washroom",
  washrrom: "washroom",
  bathrom: "bathroom",
  toliet: "toilet",
  tolet: "toilet",
  dustbeen: "dustbin",
  garbaje: "garbage",
  stinky: "stinking",
  dirtty: "dirty",
  projecter: "projector",
  projecotr: "projector",
  compter: "computer",
  computor: "computer",
  prnter: "printer",
  flr: "floor",
  blk: "block",
  rm: "room",
  nt: "not",
  wrkng: "working",
  working: "working",
  plz: "please",
  pls: "please",
  asap: "urgent",
  centrl: "central",
  liberary: "library",
  libaray: "library",
  librery: "library",
  canten: "canteen",
  cantin: "canteen",
  hostal: "hostel",
  hostle: "hostel",
};

/** Words that carry no signal for similarity or classification. */
export const STOPWORDS = new Set([
  "a", "an", "the", "is", "are", "was", "were", "be", "been", "being",
  "and", "or", "but", "if", "then", "than", "so", "because", "as",
  "of", "at", "by", "for", "with", "about", "into", "to", "from", "in", "on",
  "it", "its", "this", "that", "these", "those", "there", "here",
  "i", "we", "you", "he", "she", "they", "them", "my", "our", "your",
  "me", "us", "him", "her", "his", "their",
  "have", "has", "had", "do", "does", "did", "done",
  "will", "would", "can", "could", "should", "may", "might", "must",
  "please", "kindly", "sir", "madam", "hello", "hi", "thanks", "thank",
  "also", "very", "really", "just", "even", "much", "many", "some", "any",
  "all", "more", "most", "other", "same", "such", "only", "own", "too",
  "now", "today", "yesterday", "again", "still", "yet",
  "issue", "problem", "complaint", "report", "reporting", "kindly",
  "need", "needs", "needed", "request", "requesting", "attention",
  "regards", "respected", "dear", "team", "department",
]);

/**
 * Words we keep even though they look like stopwords, because on a complaint
 * portal they change the meaning of the sentence.
 */
const PROTECTED_WORDS = new Set(["not", "no", "none", "never", "without"]);

/** Lower-case, strip punctuation, collapse whitespace. */
export function basicNormalize(input: string): string {
  return input
    .toLowerCase()
    .normalize("NFKD")
    // Keep letters, digits and spaces; hyphens become spaces so "ab-1" -> "ab 1".
    .replace(/[‐-―_/\\]+/g, " ")
    .replace(/[^a-z0-9\s]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Apply the spelling dictionary word by word. */
export function fixSpelling(input: string): string {
  return input
    .split(" ")
    .map((w) => SPELLING_FIXES[w] ?? w)
    .join(" ");
}

/**
 * Expand digit/word floor forms to one canonical token, so "2nd floor",
 * "second floor" and "floor 2" all become "floor2".
 */
export function canonicalizeFloors(input: string): string {
  let out = input;
  for (const [digit, forms] of Object.entries(FLOOR_SYNONYMS)) {
    for (const form of forms) {
      out = out.replaceAll(form, `floor${digit}`);
    }
  }
  // "floor 2" / "floor2" -> "floor2"
  out = out.replace(/\bfloor\s+(\d)\b/g, "floor$1");
  return out;
}

/* ----------------------------------------------------------------------------
 * Precompiled substitution tables
 * ------------------------------------------------------------------------- */

/**
 * The synonym dictionaries hold roughly three hundred surface forms between
 * them. Building a `RegExp` for each one on every call made normalisation cost
 * 0.38 ms, and since each similarity metric normalises its inputs several
 * times, a single full analysis against twenty candidates took 171 ms - slow
 * enough to undermine the whole premise that the rule engines are the fast
 * default path.
 *
 * Compiling the patterns once at module load fixes that. The tables are built
 * from the same dictionaries, in the same longest-form-first order, so
 * behaviour is identical; only the cost moved from per-call to per-process.
 */
interface Substitution {
  pattern: RegExp;
  replacement: string;
}

function compileTable(
  dictionary: Record<string, string[]>,
  pluralTolerant: boolean,
): Substitution[] {
  const table: Substitution[] = [];
  for (const [canonical, forms] of Object.entries(dictionary)) {
    // Longest forms first so "main library" wins over "library".
    for (const form of [...forms].sort((a, b) => b.length - a.length)) {
      if (!pluralTolerant && form === canonical) continue;
      const escaped = form.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const suffix = pluralTolerant ? "(?:es|s)?" : "";
      table.push({
        pattern: new RegExp(`\\b${escaped}${suffix}\\b`, "g"),
        replacement: canonical,
      });
    }
  }
  return table;
}

const LOCATION_TABLE = compileTable(LOCATION_SYNONYMS, false);
const ASSET_TABLE = compileTable(ASSET_SYNONYMS, true);
const FAULT_TABLE = compileTable(FAULT_SYNONYMS, true);

function applyTable(input: string, table: Substitution[]): string {
  let out = input;
  for (const { pattern, replacement } of table) {
    // A global regex carries lastIndex state; String.replace resets it, but
    // being explicit keeps this safe if the call style ever changes.
    pattern.lastIndex = 0;
    out = out.replace(pattern, replacement);
  }
  return out;
}

/** Collapse every surface form of a campus location to its canonical key. */
export function canonicalizeLocationTerms(input: string): string {
  return applyTable(input, LOCATION_TABLE);
}

/** Collapse every surface form of a physical asset to its canonical key. */
export function canonicalizeAssetTerms(input: string): string {
  return applyTable(input, ASSET_TABLE);
}

/**
 * Collapse every surface form of a *fault* to its canonical verb.
 *
 * Runs after asset canonicalisation, and before tokenisation, so that
 * "the dust bin is full and nobody has collected it" and "the garbage bin is
 * overflowing" both reduce to "dustbin overflowing" and compare as the same
 * complaint rather than as two unrelated sentences.
 */
export function canonicalizeFaultTerms(input: string): string {
  return applyTable(input, FAULT_TABLE);
}

/**
 * Replace `phrase` with `replacement` only at word boundaries, so replacing
 * "ac" never corrupts "academic".
 *
 * `pluralTolerant` also matches a trailing "s" or "es" on the final word and
 * folds it into the canonical form. This matters: two reports both saying
 * "the taps are dry" were scoring as if no asset had been named at all,
 * because the asset dictionary only knew the singular "tap". Locations are
 * matched without it, since "libraries" is not a thing on this campus.
 */
export function replaceWholePhrase(
  haystack: string,
  phrase: string,
  replacement: string,
  pluralTolerant = false,
): string {
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const suffix = pluralTolerant ? "(?:es|s)?" : "";
  return haystack.replace(
    new RegExp(`\\b${escaped}${suffix}\\b`, "g"),
    replacement,
  );
}

/* ----------------------------------------------------------------------------
 * Memoisation
 * ------------------------------------------------------------------------- */

/**
 * Normalisation is pure, and the same strings are normalised many times over.
 * Comparing one report against twenty candidates runs four metrics, and each
 * metric independently tokenises or n-grams both sides - so a single candidate
 * pair normalises the same two strings roughly a dozen times.
 *
 * A plain bounded map removes that duplicated work. It is keyed on the exact
 * input string and holds no state beyond the result, so memoising cannot
 * change an answer - only how long it takes to get it.
 */
const MEMO_LIMIT = 512;

function memoize(fn: (input: string) => string): (input: string) => string {
  const cache = new Map<string, string>();
  return (input: string): string => {
    const hit = cache.get(input);
    if (hit !== undefined) return hit;

    const value = fn(input);

    // Crude eviction: clearing wholesale is cheaper than tracking recency, and
    // within one request the working set is far below the limit anyway.
    if (cache.size >= MEMO_LIMIT) cache.clear();
    cache.set(input, value);
    return value;
  };
}

/**
 * The full pipeline used for similarity work.
 *
 * Order matters: spelling first (so "liberary" can match the library synonym),
 * then floors, then multi-word locations, assets and faults, all of which must
 * run before tokenisation splits the phrases apart.
 */
export const normalizeForSimilarity = memoize((input: string): string => {
  let out = basicNormalize(input);
  out = fixSpelling(out);
  out = canonicalizeFloors(out);
  out = canonicalizeLocationTerms(out);
  out = canonicalizeAssetTerms(out);
  out = canonicalizeFaultTerms(out);
  return out.replace(/\s+/g, " ").trim();
});

/**
 * Lighter pipeline used for classification: keeps the original phrasing of
 * assets (the lexicon matches surface forms itself) but fixes spelling, which
 * the lexicon cannot do.
 */
export const normalizeForClassification = memoize((input: string): string => {
  let out = basicNormalize(input);
  out = fixSpelling(out);
  out = canonicalizeFloors(out);
  return out.replace(/\s+/g, " ").trim();
});

/**
 * Very light stemmer: trims only the English suffixes that matter here.
 *
 * Kept deliberately crude, but with one guard that a real test caught: a bare
 * "s" must not be stripped from a word that ends in a double "s" or in "us" /
 * "is". Without it "class" became "clas" while "classes" became "class", so
 * the two most common words on a campus complaint portal stopped matching
 * each other.
 */
export function stem(word: string): string {
  // Four-letter plurals matter here ("taps", "fans", "legs"), so the floor is
  // 3 rather than 4. Stemming is applied to both sides of every comparison,
  // so the occasional odd output ("goes" -> "goe") is symmetric and harmless.
  if (word.length <= 3) return word;

  for (const suffix of ["ings", "ing", "edly", "ed", "es", "s"]) {
    if (!word.endsWith(suffix)) continue;
    if (word.length - suffix.length < 3) continue;

    if (suffix === "s") {
      // "class", "campus", "analysis" keep their final s.
      if (/(?:ss|us|is)$/.test(word)) return word;
    }

    const base = word.slice(0, -suffix.length);
    return base.length >= 3 ? base : word;
  }
  return word;
}

/** True when a token should be dropped before similarity scoring. */
export function isNoiseToken(token: string): boolean {
  if (PROTECTED_WORDS.has(token)) return false;
  if (token.length <= 1) return true;
  return STOPWORDS.has(token);
}
