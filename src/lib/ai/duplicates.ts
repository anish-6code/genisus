/**
 * Intelligent duplicate detection (PS 9 sections 5.C and 6.1).
 *
 * The demo scenario is exactly this: two students report the same leaking
 * water dispenser near the library, and CampusFix notices. The hard part is
 * noticing *without* also linking two unrelated "fan not working" reports from
 * different blocks, which would be an obvious failure in front of judges.
 *
 * Pipeline:
 *   1. Candidate filtering  - drop resolved issues, issues outside the
 *                             lookback window, and already-linked duplicates.
 *   2. Cheap pre-filter     - trigram floor, so we never run the expensive
 *                             signals on obviously unrelated pairs.
 *   3. Six-signal scoring   - description, title, asset, location, category,
 *                             recency, each independently explainable.
 *   4. Fusion and guards    - weighted sum, then a cross-location rule that
 *                             demands much stronger text evidence when the two
 *                             reports are not in the same place.
 *   5. Verdict and reasons  - banded, always "requires confirmation".
 *
 * Nothing in here mutates or closes anything. The output is a ranked list of
 * suggestions for an administrator to confirm, as PS 9 requires: confirmed
 * duplicates are *linked* to a main issue, never silently discarded.
 */

import { DUPLICATES, DUPLICATE_WEIGHTS, PRIORITY, SEMANTIC_WEIGHT } from "./config";
import { assessSafety } from "./priority";
import type {
  DuplicateMatch,
  DuplicateReport,
  DuplicateSignals,
  DuplicateVerdict,
  ExistingIssue,
  IssueInput,
  Reason,
  SuggestionEngine,
} from "@/types/ai";
import {
  buildIndex,
  tfidfSimilarity,
  topSharedTerms,
  type TfIdfIndex,
} from "@/lib/similarity/tfidf";
import {
  clamp01,
  descriptionSimilarity,
  round,
  titleSimilarity,
  trigramSimilarity,
} from "@/lib/similarity/metrics";
import { describeLocationMatch, locationSimilarity } from "@/lib/similarity/location";
import { assetOverlap, sharedAssets } from "@/lib/similarity/assets";
import { normalizeForClassification } from "@/lib/similarity/normalize";

export interface DuplicateOptions {
  now?: Date;
  /**
   * Optional semantic scores from an embedding model, keyed by issue id. When
   * present they are blended in as a seventh signal; when absent the fused
   * score is renormalised so the result stays comparable.
   */
  semanticScores?: Map<string, number> | null;
  engine?: SuggestionEngine;
  maxMatches?: number;
}

/* ----------------------------------------------------------------------------
 * Candidate filtering
 * ------------------------------------------------------------------------- */

/**
 * Which existing issues are worth comparing at all.
 *
 * Resolved issues are excluded because PS 9 asks us to compare against
 * *existing unresolved* issues - re-linking a closed job would reopen noise.
 * Issues already linked to a parent are excluded so we suggest the parent, not
 * a chain of children.
 */
export function selectCandidates(
  input: IssueInput,
  existing: ExistingIssue[],
  now: Date,
): ExistingIssue[] {
  const cutoff = now.getTime() - DUPLICATES.lookbackDays * 86_400_000;

  return existing.filter((issue) => {
    if (input.id && issue.id === input.id) return false;
    if (issue.status === "Resolved") return false;
    if (issue.duplicateOf) return false;
    const reported = new Date(issue.reportedAt).getTime();
    if (Number.isFinite(reported) && reported < cutoff) return false;
    return true;
  });
}

/* ----------------------------------------------------------------------------
 * Signals
 * ------------------------------------------------------------------------- */

/** Exponential recency decay: identical problems are usually reported close together. */
function timeProximity(aIso: string | undefined, bIso: string, now: Date): number {
  const a = aIso ? new Date(aIso).getTime() : now.getTime();
  const b = new Date(bIso).getTime();
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0.5;
  const hours = Math.abs(a - b) / 3_600_000;
  return clamp01(Math.exp(-hours / DUPLICATES.timeDecayHours));
}

/** Compute every signal for one candidate pair. */
function computeSignals(
  input: IssueInput,
  candidate: ExistingIssue,
  index: TfIdfIndex,
  now: Date,
  semantic: number | undefined,
): DuplicateSignals {
  const inputBody = `${input.title} ${input.description}`;
  const candidateBody = `${candidate.title} ${candidate.description}`;

  // Blend corpus-aware TF-IDF cosine with corpus-free token overlap. TF-IDF
  // suppresses boilerplate; the overlap term keeps very short reports scoring.
  const tfidf = tfidfSimilarity(inputBody, candidateBody, index);
  const lexical = descriptionSimilarity(inputBody, candidateBody);

  return {
    descriptionSimilarity: round(clamp01(0.6 * tfidf + 0.4 * lexical), 3),
    titleSimilarity: round(titleSimilarity(input.title, candidate.title), 3),
    assetOverlap: round(assetOverlap(inputBody, candidateBody), 3),
    locationMatch: round(locationSimilarity(input.location, candidate.location), 3),
    categoryMatch: input.category
      ? input.category === candidate.category
        ? 1
        : 0
      : 0.5,
    timeProximity: round(timeProximity(input.reportedAt, candidate.reportedAt, now), 3),
    ...(semantic !== undefined ? { semanticSimilarity: round(semantic, 3) } : {}),
  };
}

/** Weighted fusion of the signals into a single 0..1 score. */
function fuseSignals(signals: DuplicateSignals): number {
  let total =
    signals.descriptionSimilarity * DUPLICATE_WEIGHTS.descriptionSimilarity +
    signals.titleSimilarity * DUPLICATE_WEIGHTS.titleSimilarity +
    signals.assetOverlap * DUPLICATE_WEIGHTS.assetOverlap +
    signals.locationMatch * DUPLICATE_WEIGHTS.locationMatch +
    signals.categoryMatch * DUPLICATE_WEIGHTS.categoryMatch +
    signals.timeProximity * DUPLICATE_WEIGHTS.timeProximity;

  let weightSum = Object.values(DUPLICATE_WEIGHTS).reduce((a, b) => a + b, 0);

  if (signals.semanticSimilarity !== undefined) {
    total += signals.semanticSimilarity * SEMANTIC_WEIGHT;
    weightSum += SEMANTIC_WEIGHT;
  }

  return clamp01(total / weightSum);
}

/**
 * Guard against the most damaging false positive: two similar-sounding reports
 * in genuinely different places.
 *
 * On a campus, the same sentence recurs constantly ("projector not working",
 * "fan not working"). Location is what distinguishes them, so when locations
 * do not agree we demand near-identical text before reporting the pair at all.
 */
function applyLocationGuard(
  score: number,
  signals: DuplicateSignals,
): { score: number; reason: Reason | null } {
  if (signals.locationMatch >= 0.5) return { score, reason: null };

  const textEvidence = Math.max(
    signals.descriptionSimilarity,
    signals.titleSimilarity,
  );

  if (textEvidence >= DUPLICATES.crossLocationTextFloor) {
    // Text is nearly identical: keep it, but damp the score and say why.
    return {
      score: round(score * 0.85, 3),
      reason: {
        code: "CROSS_LOCATION_ALLOWED",
        message:
          "Locations do not clearly match, but the wording is almost identical - worth checking whether one of the locations was entered incorrectly.",
        impact: -5,
      },
    };
  }

  return {
    score: round(score * 0.55, 3),
    reason: {
      code: "LOCATION_MISMATCH",
      message:
        "Locations do not match, so these are most likely two separate problems.",
      impact: -20,
    },
  };
}

/* ----------------------------------------------------------------------------
 * Explanations
 * ------------------------------------------------------------------------- */

function buildReasons(
  input: IssueInput,
  candidate: ExistingIssue,
  signals: DuplicateSignals,
  shared: string[],
  guardReason: Reason | null,
): Reason[] {
  const reasons: Reason[] = [];

  const assets = sharedAssets(
    `${input.title} ${input.description}`,
    `${candidate.title} ${candidate.description}`,
  );
  if (assets.length > 0) {
    reasons.push({
      code: "SAME_ASSET",
      message: `Both reports describe the same item: ${assets.join(", ")}.`,
      impact: round(signals.assetOverlap * DUPLICATE_WEIGHTS.assetOverlap * 100, 1),
      evidence: assets,
    });
  }

  if (signals.locationMatch >= 0.5) {
    reasons.push({
      code: "LOCATION_MATCH",
      message: capitalize(`${describeLocationMatch(input.location, candidate.location)}.`),
      impact: round(signals.locationMatch * DUPLICATE_WEIGHTS.locationMatch * 100, 1),
    });
  }

  if (signals.descriptionSimilarity >= 0.35 && shared.length > 0) {
    reasons.push({
      code: "SHARED_TERMS",
      message: `Both descriptions mention ${shared.slice(0, 4).map((t) => `"${t}"`).join(", ")}.`,
      impact: round(
        signals.descriptionSimilarity * DUPLICATE_WEIGHTS.descriptionSimilarity * 100,
        1,
      ),
      evidence: shared.slice(0, 6),
    });
  }

  if (signals.titleSimilarity >= 0.6) {
    reasons.push({
      code: "SIMILAR_TITLE",
      message: `Titles are closely worded ("${candidate.title}").`,
      impact: round(signals.titleSimilarity * DUPLICATE_WEIGHTS.titleSimilarity * 100, 1),
    });
  }

  if (signals.timeProximity >= 0.7) {
    reasons.push({
      code: "REPORTED_CLOSE_IN_TIME",
      message: "Both reports were filed within a short span of each other.",
      impact: round(signals.timeProximity * DUPLICATE_WEIGHTS.timeProximity * 100, 1),
    });
  }

  if (signals.categoryMatch === 0 && input.category) {
    reasons.push({
      code: "CATEGORY_DIFFERS",
      message: `Categories differ (${input.category} vs ${candidate.category}), which weakens the match.`,
      impact: -5,
    });
  }

  if (guardReason) reasons.push(guardReason);

  return reasons.sort((a, b) => Math.abs(b.impact) - Math.abs(a.impact));
}

function verdictFor(score: number): DuplicateVerdict | null {
  if (score >= DUPLICATES.likelyThreshold) return "likely_duplicate";
  if (score >= DUPLICATES.possibleThreshold) return "possible_duplicate";
  if (score >= DUPLICATES.weakThreshold) return "weak_match";
  return null;
}

/* ----------------------------------------------------------------------------
 * Public entry point
 * ------------------------------------------------------------------------- */

/**
 * Find existing issues that may describe the same underlying problem.
 *
 * Deterministic, offline and synchronous. The optional embedding scores are the
 * only place an external model can participate, and their absence only changes
 * precision, never correctness.
 */
export function findDuplicates(
  input: IssueInput,
  existing: ExistingIssue[],
  options: DuplicateOptions = {},
): DuplicateReport {
  const now = options.now ?? new Date();
  const maxMatches = options.maxMatches ?? DUPLICATES.maxMatches;
  const candidates = selectCandidates(input, existing, now);

  if (candidates.length === 0) {
    return {
      matches: [],
      best: null,
      comparedCount: 0,
      engine: options.engine ?? "rules",
    };
  }

  const inputBody = `${input.title} ${input.description}`;

  // IDF corpus: the candidates plus the new report, so "not working" is
  // correctly recognised as uninformative within this request.
  const index = buildIndex([
    inputBody,
    ...candidates.map((c) => `${c.title} ${c.description}`),
  ]);

  const inputSafety = assessSafety(
    normalizeForClassification(inputBody),
  ).value;

  const matches: DuplicateMatch[] = [];

  for (const candidate of candidates) {
    const candidateBody = `${candidate.title} ${candidate.description}`;

    // Cheap pre-filter before the expensive signals.
    const quick = Math.max(
      trigramSimilarity(input.title, candidate.title),
      trigramSimilarity(inputBody, candidateBody),
    );
    if (quick < DUPLICATES.candidateFloor) continue;

    const semantic = options.semanticScores?.get(candidate.id);
    const signals = computeSignals(input, candidate, index, now, semantic);

    const fused = fuseSignals(signals);
    const guarded = applyLocationGuard(fused, signals);
    const score = round(guarded.score, 3);

    const verdict = verdictFor(score);
    if (!verdict) continue;

    const shared = topSharedTerms(inputBody, candidateBody, index, 6);
    const candidateSafety = assessSafety(
      normalizeForClassification(candidateBody),
    ).value;

    matches.push({
      issueId: candidate.id,
      title: candidate.title,
      location: candidate.location,
      category: candidate.category,
      status: candidate.status,
      reportedAt: candidate.reportedAt,
      score,
      verdict,
      signals,
      reasons: buildReasons(input, candidate, signals, shared, guarded.reason),
      sharedTerms: shared,
      requiresConfirmation: true,
      doNotAutoMerge:
        inputSafety >= PRIORITY.safetyCriticalThreshold ||
        candidateSafety >= PRIORITY.safetyCriticalThreshold,
    });
  }

  matches.sort((a, b) => b.score - a.score);
  const top = matches.slice(0, maxMatches);

  return {
    matches: top,
    best: top[0] ?? null,
    comparedCount: candidates.length,
    engine: options.engine ?? (options.semanticScores ? "hybrid" : "rules"),
  };
}

function capitalize(text: string): string {
  return text.length === 0 ? text : text[0]!.toUpperCase() + text.slice(1);
}
