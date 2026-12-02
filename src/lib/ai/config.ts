/**
 * Every tunable number in the AI module lives here.
 *
 * Why one file: during the hackathon we will want to nudge a threshold while
 * the demo is running. Hunting for magic numbers scattered across eight modules
 * at hour eleven is how teams break working code. Change a value here, run
 * `npm run ai:eval`, and you immediately see whether accuracy moved.
 */

import type { IssuePriority, PriorityFactorKey } from "@/types/ai";

export const AI_MODULE_VERSION = "1.1.0";

/* ----------------------------------------------------------------------------
 * Categorization
 * ------------------------------------------------------------------------- */

export const CATEGORIZATION = {
  /**
   * Minimum rule-engine score before we trust the lexicon at all. Below this
   * the text carried no recognisable campus vocabulary and we fall back to
   * "Other" (or to the LLM, if it is available).
   */
  minRuleScore: 2.5,
  /**
   * How much the winning score must exceed the runner-up for the suggestion to
   * count as confident. A thin margin means two categories genuinely overlap
   * (e.g. a leaking pipe that also made the floor filthy).
   */
  decisiveMargin: 3.0,
  /** Weight given to the student's own category pick, as a lexicon-score bonus. */
  studentPickBonus: 1.5,
  /** Weight of location-derived priors, e.g. "washroom" implying hygiene. */
  locationPriorWeight: 1.2,
  /**
   * When rules and LLM disagree, the rules win only if their margin is at
   * least this large; otherwise we defer to the LLM's semantic judgement.
   */
  rulesOverrideMargin: 4.0,
  /** Confidence reported when the lexicon found nothing and we answered "Other". */
  fallbackConfidence: 0.25,
  /** Below this confidence the UI should ask the student/admin to confirm. */
  reviewThreshold: 0.55,
} as const;

/* ----------------------------------------------------------------------------
 * Priority
 * ------------------------------------------------------------------------- */

/**
 * Factor weights. These are the five factors PS 9 section 5.D names, plus
 * crowd corroboration. They sum to 1.0 so the raw score lands in 0..100
 * without extra normalisation - keep that true when you edit them.
 */
export const PRIORITY_WEIGHTS: Record<PriorityFactorKey, number> = {
  safetyRisk: 0.32,
  // Raised from 0.17 after calibration: a projector failing during a lab exam
  // was landing on Medium, which is plainly wrong. Disruption to teaching and
  // assessment is the second most consequential factor on a campus, not the
  // fourth.
  activityDisruption: 0.24,
  // Lowered from 0.21 to compensate. High footfall alone was pushing trivial
  // faults in busy buildings above real faults in quiet ones.
  peopleAffected: 0.18,
  recurrence: 0.11,
  timeElapsed: 0.08,
  corroboration: 0.07,
};

export const PRIORITY_LABELS: Record<PriorityFactorKey, string> = {
  safetyRisk: "Safety risk",
  peopleAffected: "People affected",
  activityDisruption: "Disruption to campus activities",
  recurrence: "Recurring problem",
  timeElapsed: "Time since reported",
  corroboration: "Confirmed by others",
};

/**
 * Score -> band cut-offs.
 *
 * These are not round numbers chosen by taste. They were read off the score
 * distribution of the 42-report golden set (`npx tsx scripts/calibrate.ts`,
 * which prints the distribution and the widest separating gap for each
 * boundary). The 18 boundary, for instance, sits in the gap between the
 * highest Low-labelled report (16.6) and the lowest Medium-labelled one
 * (18.8).
 *
 * Re-run the calibration script after touching any weight or detector; if a
 * boundary stops separating, that is a signal the detectors are too weak, not
 * a licence to nudge the number.
 */
export const PRIORITY_BANDS: Array<{ min: number; priority: IssuePriority }> = [
  { min: 50, priority: "Critical" },
  { min: 38, priority: "High" },
  { min: 18, priority: "Medium" },
  { min: 0, priority: "Low" },
];

export const PRIORITY = {
  /**
   * Safety score at or above this marks the issue safety-critical: it gets
   * flagged for prompt human review and cannot be filed below `safetyFloor`.
   * This implements the PS 9 rule that AI must not suppress safety reports.
   */
  safetyCriticalThreshold: 0.55,
  /** Lowest priority a safety-critical issue may be assigned. */
  safetyFloor: "High" as IssuePriority,
  /**
   * An unmistakable hazard (live exposed wire, gas leak, fire) goes straight
   * to Critical regardless of the other factors.
   */
  severeHazardThreshold: 0.85,
  /**
   * Disruption score at or above which the issue is blocking an activity that
   * cannot simply be rescheduled - an examination or placement drive in
   * progress, a class that could not be held. Such issues get a High floor for
   * the same reason safety ones do: the cost of being an hour late is not
   * recoverable. Unlike the safety floor this does not demand human review.
   */
  activityCriticalThreshold: 0.85,
  activityFloor: "High" as IssuePriority,
  /** Hours after which the time-elapsed factor saturates at 1.0. */
  ageSaturationHours: 72,
  /** Confirmations needed for corroboration to saturate at 1.0. */
  corroborationSaturation: 4,
  /** Prior reports at the same place/category needed for recurrence to saturate. */
  recurrenceSaturation: 3,
} as const;

/**
 * Response-time expectations per band, in hours. Used only by the insights
 * engine to raise aging alerts - this is our own operational target, not a
 * commitment published to students.
 */
export const PRIORITY_SLA_HOURS: Record<IssuePriority, number> = {
  Critical: 4,
  High: 24,
  Medium: 72,
  Low: 168,
};

/* ----------------------------------------------------------------------------
 * Duplicate detection
 * ------------------------------------------------------------------------- */

/**
 * Signal weights for the fused duplicate score. Description similarity leads,
 * but location is the strongest disambiguator on a campus: two identical
 * "fan not working" reports in different blocks are two real problems.
 */
export const DUPLICATE_WEIGHTS = {
  descriptionSimilarity: 0.30,
  titleSimilarity: 0.20,
  assetOverlap: 0.18,
  locationMatch: 0.20,
  categoryMatch: 0.07,
  timeProximity: 0.05,
} as const;

/** Extra weight folded in when embeddings are available. */
export const SEMANTIC_WEIGHT = 0.25;

export const DUPLICATES = {
  /** At or above: "this is very likely the same problem". */
  likelyThreshold: 0.72,
  /** At or above: "worth an administrator's glance". */
  possibleThreshold: 0.52,
  /** Below this the pair is not reported at all. */
  weakThreshold: 0.38,
  /** Most matches returned to the UI. */
  maxMatches: 5,
  /** Ignore existing issues older than this when looking for duplicates. */
  lookbackDays: 30,
  /** Hours over which the time-proximity signal decays to ~0.37. */
  timeDecayHours: 96,
  /**
   * A different-location pair must beat this on text alone to be reported.
   * Stops "projector not working" in two separate classrooms being linked.
   */
  crossLocationTextFloor: 0.74,
  /**
   * Candidate pre-filter: skip pairs whose cheap title/description trigram
   * score is below this before running the expensive signals.
   */
  candidateFloor: 0.14,
} as const;

/* ----------------------------------------------------------------------------
 * Frequency analysis
 * ------------------------------------------------------------------------- */

export const FREQUENCY = {
  /** Only complaints this recent count as "the same recurring problem". */
  lookbackDays: 60,
  /** A location score at or above this means "the same place". */
  locationThreshold: 0.6,
  /** Asset overlap at or above this means "the same kind of fault". */
  assetThreshold: 0.5,
  /** Count at which the frequency score reaches ~63% (1 - 1/e). */
  saturationCount: 3,
} as const;

/* ----------------------------------------------------------------------------
 * Spam suspicion
 * ------------------------------------------------------------------------- */

export const SPAM = {
  /** Fused score cut-offs for the suspicion bands. */
  lowThreshold: 0.2,
  elevatedThreshold: 0.45,
  highThreshold: 0.7,
  /** Same reporter, near-identical text, within this many hours. */
  repeatWindowHours: 24,
  /** This many reports from one reporter within the burst window is a burst. */
  burstCount: 4,
  burstWindowHours: 1,
  /** A description with fewer meaningful words than this is "too thin". */
  minMeaningfulWords: 3,
  /** Fraction of letters in capitals above which text counts as shouting. */
  shoutingRatio: 0.7,
} as const;

/* ----------------------------------------------------------------------------
 * LLM provider
 * ------------------------------------------------------------------------- */

export const LLM = {
  /** Hard ceiling on a single model call. The rule engine is never this slow. */
  timeoutMs: 6_000,
  /** One retry only; a hackathon demo cannot wait out a long backoff. */
  maxRetries: 1,
  retryBaseDelayMs: 350,
  /** Consecutive failures before the circuit opens and we stop calling out. */
  circuitFailureThreshold: 3,
  /** How long the circuit stays open before a single probe is allowed. */
  circuitResetMs: 60_000,
  /** Characters of description sent to the model. Trimmed to bound cost. */
  maxDescriptionChars: 1_200,
  /** Entries in the in-process analysis cache. */
  cacheSize: 200,
  cacheTtlMs: 5 * 60_000,
  /** Low temperature: we want a classifier, not a writer. */
  temperature: 0.1,
  maxOutputTokens: 700,
  defaultModel: "gemini-2.0-flash",
} as const;

/* ----------------------------------------------------------------------------
 * API route guards
 * ------------------------------------------------------------------------- */

export const API_LIMITS = {
  /**
   * Largest JSON body accepted by an AI route.
   *
   * Sized so that `maxCandidateIssues` is the binding limit, not this. At the
   * original 32 KB the byte guard always tripped first and the candidate limit
   * below was unreachable dead config - a test caught exactly that. A few
   * hundred open issues for duplicate comparison is a legitimate payload, so
   * the ceiling has to accommodate it while still bounding abuse.
   */
  maxBodyBytes: 256 * 1024,
  maxTitleChars: 200,
  maxDescriptionChars: 4_000,
  maxLocationChars: 200,
  /** Existing issues a client may send for comparison in one request. */
  maxCandidateIssues: 300,
  /** Issue rows accepted by the insights route. */
  maxInsightRows: 5_000,
  /** Token bucket: requests per window, per caller. */
  rateLimitRequests: 30,
  rateLimitWindowMs: 60_000,
} as const;

/* ----------------------------------------------------------------------------
 * Insights
 * ------------------------------------------------------------------------- */

export const INSIGHTS = {
  /** Length of the "recent" window used for trend comparison, in days. */
  trendWindowDays: 7,
  /** A location/category pair needs this many reports to count as a hotspot. */
  minHotspotCount: 2,
  maxHotspots: 8,
  /** Relative change needed before a trend is called rising or falling. */
  trendDelta: 0.25,
} as const;

/* ----------------------------------------------------------------------------
 * Environment
 * ------------------------------------------------------------------------- */

/**
 * Server-only environment reader.
 *
 * The API key is read through this helper and nowhere else, which makes it easy
 * to prove by grep that no key reaches the client bundle. Note the absence of
 * any NEXT_PUBLIC_ name: an AI key in a NEXT_PUBLIC_ variable would be shipped
 * to every visitor's browser.
 */
export function readAiEnv() {
  const env = typeof process !== "undefined" ? process.env : {};
  return {
    apiKey: env.GEMINI_API_KEY ?? env.GOOGLE_API_KEY ?? "",
    model: env.GEMINI_MODEL || LLM.defaultModel,
    /** Set AI_DISABLE_LLM=1 to force pure rule-based mode (used by tests). */
    llmDisabled: env.AI_DISABLE_LLM === "1" || env.AI_DISABLE_LLM === "true",
    /** Set AI_REQUIRE_AUTH=0 only for local development. */
    requireAuth: env.AI_REQUIRE_AUTH !== "0" && env.AI_REQUIRE_AUTH !== "false",
  };
}

/** True when a language model is configured and permitted to run. */
export function isLlmEnabled(): boolean {
  const { apiKey, llmDisabled } = readAiEnv();
  return Boolean(apiKey) && !llmDisabled;
}
