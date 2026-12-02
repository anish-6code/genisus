/**
 * Explainable priority recommendation (PS 9 sections 5.D and 6.2).
 *
 * This is the module that separates CampusFix from a complaint form with a
 * dropdown. Instead of asking a model "how urgent is this?" and printing a
 * number nobody can argue with, we score the five factors PS 9 actually names,
 * show each factor's contribution, and let the administrator see the
 * arithmetic:
 *
 *     Safety risk            0.90 x 0.34 = 30.6
 *     People affected        0.90 x 0.21 = 18.9
 *     Activity disruption    0.00 x 0.17 =  0.0
 *     Recurring problem      0.33 x 0.12 =  4.0
 *     Time since reported    0.05 x 0.09 =  0.5
 *     Confirmed by others    0.50 x 0.07 =  3.5
 *     ----------------------------------------
 *     score 57.5  ->  High
 *
 * Two safety rules are hard-coded because PS 9 requires them:
 *   - A safety-critical report is flagged for prompt human review.
 *   - A safety-critical report can never be filed below High, whatever the
 *     other factors say. The AI may raise urgency; it may not suppress it.
 */

import { PRIORITY, PRIORITY_BANDS, PRIORITY_LABELS, PRIORITY_WEIGHTS } from "./config";
import {
  DISRUPTION_TERMS,
  DURATION_PATTERNS,
  LOCATION_EXPOSURE,
  RECURRENCE_TERMS,
  SAFETY_COMBINATIONS,
  SAFETY_TERMS,
  SCOPE_PHRASES,
} from "./taxonomy";
import type {
  ExistingIssue,
  IssueInput,
  IssuePriority,
  PriorityFactor,
  PriorityFactorKey,
  PrioritySuggestion,
  Reason,
  SuggestionEngine,
} from "@/types/ai";
import { clamp01, round } from "@/lib/similarity/metrics";
import { normalizeForClassification } from "@/lib/similarity/normalize";
import { locationSimilarity } from "@/lib/similarity/location";

/* ----------------------------------------------------------------------------
 * Individual factor assessments
 * ------------------------------------------------------------------------- */

interface FactorAssessment {
  value: number;
  reasons: Reason[];
}

/**
 * Safety risk - the heaviest factor.
 *
 * Takes the maximum severity rather than a sum: one live wire is a Critical
 * hazard on its own, and summing would let three mild terms ("dark", "slip",
 * "sewage") outrank it. Combination rules then catch hazards that no single
 * word expresses, like water next to a socket.
 */
export function assessSafety(text: string): FactorAssessment {
  const reasons: Reason[] = [];
  let value = 0;

  for (const { term, severity, note } of SAFETY_TERMS) {
    if (!includesPhrase(text, term)) continue;
    if (severity > value) value = severity;
    reasons.push({
      code: "SAFETY_HAZARD_TERM",
      message: `Report mentions "${term}" - ${note}.`,
      impact: round(severity * 100 * PRIORITY_WEIGHTS.safetyRisk, 1),
      evidence: [term],
    });
  }

  for (const combo of SAFETY_COMBINATIONS) {
    const hits = combo.groups.map((group) =>
      group.find((term) => includesPhrase(text, term)),
    );
    if (hits.some((hit) => hit === undefined)) continue;
    if (combo.severity > value) value = combo.severity;
    reasons.push({
      code: "SAFETY_COMBINATION",
      message: `${capitalize(combo.note)}.`,
      impact: round(combo.severity * 100 * PRIORITY_WEIGHTS.safetyRisk, 1),
      evidence: hits.filter((h): h is string => Boolean(h)),
    });
  }

  // Keep only the few strongest reasons - an admin reads bullets, not a log.
  reasons.sort((a, b) => b.impact - a.impact);
  return { value: clamp01(value), reasons: reasons.slice(0, 3) };
}

/**
 * People affected - combines where it happened with how wide the report says
 * the impact is. The wider of the two wins: a complaint about the whole block
 * matters even if it names a single room.
 */
export function assessPeopleAffected(
  text: string,
  location: string,
): FactorAssessment {
  const reasons: Reason[] = [];
  const haystack = `${location} ${text}`;

  let locationExposure = 0;
  let locationKeyword = "";
  for (const { keyword, exposure } of LOCATION_EXPOSURE) {
    if (!includesPhrase(haystack, keyword)) continue;
    if (exposure > locationExposure) {
      locationExposure = exposure;
      locationKeyword = keyword;
    }
  }

  let scopeExposure = 0;
  let scopePhrase = "";
  let narrowing = false;
  for (const { phrase, exposure } of SCOPE_PHRASES) {
    if (!includesPhrase(text, phrase)) continue;
    if (exposure <= 0.25) {
      // Phrases like "my room" / "only one" narrow the scope.
      narrowing = true;
      continue;
    }
    if (exposure > scopeExposure) {
      scopeExposure = exposure;
      scopePhrase = phrase;
    }
  }

  let value = Math.max(locationExposure, scopeExposure);
  // Default for an unrecognised location: assume a moderate footprint rather
  // than zero, so a vague report is not silently deprioritised.
  if (value === 0) value = 0.4;
  if (narrowing && scopeExposure === 0) value = Math.min(value, 0.35);

  if (scopePhrase) {
    reasons.push({
      code: "WIDE_SCOPE",
      message: `Report says "${scopePhrase}", so many people are affected.`,
      impact: round(scopeExposure * 100 * PRIORITY_WEIGHTS.peopleAffected, 1),
      evidence: [scopePhrase],
    });
  }
  if (locationKeyword && locationExposure >= 0.6) {
    reasons.push({
      code: "HIGH_FOOTFALL_LOCATION",
      message: `${capitalize(locationKeyword)} is a high-traffic location.`,
      impact: round(locationExposure * 100 * PRIORITY_WEIGHTS.peopleAffected, 1),
      evidence: [locationKeyword],
    });
  }
  if (narrowing && reasons.length === 0) {
    reasons.push({
      code: "NARROW_SCOPE",
      message: "Report describes a single room or fitting, so impact is limited.",
      impact: -2,
    });
  }

  return { value: clamp01(value), reasons };
}

/** Disruption to teaching, exams and placements. */
export function assessDisruption(text: string): FactorAssessment {
  const reasons: Reason[] = [];
  let value = 0;

  for (const { term, weight, note } of DISRUPTION_TERMS) {
    if (!includesPhrase(text, term)) continue;
    if (weight > value) value = weight;
    reasons.push({
      code: "ACTIVITY_DISRUPTION",
      message: `${capitalize(note)} ("${term}").`,
      impact: round(weight * 100 * PRIORITY_WEIGHTS.activityDisruption, 1),
      evidence: [term],
    });
  }

  reasons.sort((a, b) => b.impact - a.impact);
  return { value: clamp01(value), reasons: reasons.slice(0, 2) };
}

/**
 * How long the problem has existed.
 *
 * Two independent clocks matter, and using only one was a real defect caught
 * by the golden set:
 *
 *   - how long the *report* has been open (from `reportedAt`), and
 *   - how long the *fault* has existed, which the student states in prose
 *     ("not working since last week", "no water since morning").
 *
 * A complaint filed thirty seconds ago about a tap that has leaked for a week
 * is not a fresh problem, so we take the larger of the two. Both saturate,
 * because the gap between three days and three weeks of neglect is a backlog
 * question - the aging alerts in the insights module own that separately.
 */
export function assessTimeElapsed(
  reportedAt: string | undefined,
  now: Date,
  text = "",
): FactorAssessment {
  const reasons: Reason[] = [];

  let reportAgeHours = 0;
  if (reportedAt) {
    const reported = new Date(reportedAt);
    if (!Number.isNaN(reported.getTime())) {
      reportAgeHours = Math.max(0, (now.getTime() - reported.getTime()) / 3_600_000);
    }
  }

  // Duration the reporter described in their own words.
  let statedHours = 0;
  let statedLabel = "";
  for (const { pattern, hours, label } of DURATION_PATTERNS) {
    const match = pattern.exec(text);
    if (!match) continue;
    // "for 5 days" -> 5 * 24; a pattern without a number uses its own value.
    const captured = match[1] ? Number(match[1]) : null;
    const resolved =
      captured !== null && Number.isFinite(captured) && captured > 0
        ? Math.min(captured, 60) * hours
        : hours;
    if (resolved > statedHours) {
      statedHours = resolved;
      statedLabel = label;
    }
  }

  const hours = Math.max(reportAgeHours, statedHours);
  const value = clamp01(hours / PRIORITY.ageSaturationHours);

  if (statedHours >= 6 && statedHours >= reportAgeHours) {
    reasons.push({
      code: "FAULT_ONGOING",
      message: `The reporter says the problem has existed ${statedLabel} (about ${formatAge(statedHours)}).`,
      impact: round(value * 100 * PRIORITY_WEIGHTS.timeElapsed, 1),
      evidence: [statedLabel],
    });
  } else if (reportAgeHours >= 24) {
    reasons.push({
      code: "AGED_REPORT",
      message: `Reported ${formatAge(reportAgeHours)} ago and still open.`,
      impact: round(value * 100 * PRIORITY_WEIGHTS.timeElapsed, 1),
    });
  }

  return { value, reasons };
}

/**
 * Recurrence, from two independent sources: what the reporter wrote ("this is
 * the third time") and what the database shows (prior issues at the same place
 * and category). The database evidence is the stronger of the two.
 */
export function assessRecurrence(
  text: string,
  input: IssueInput,
  history: ExistingIssue[],
): FactorAssessment {
  const reasons: Reason[] = [];
  let value = 0;

  const phrase = RECURRENCE_TERMS.find((term) => includesPhrase(text, term));
  if (phrase) {
    value = 0.55;
    reasons.push({
      code: "REPORTER_SAYS_RECURRING",
      message: `Reporter indicates this is a repeat problem ("${phrase}").`,
      impact: round(0.55 * 100 * PRIORITY_WEIGHTS.recurrence, 1),
      evidence: [phrase],
    });
  }

  if (history.length > 0 && input.location) {
    const priorAtSamePlace = history.filter((issue) => {
      if (input.id && issue.id === input.id) return false;
      if (input.category && issue.category !== input.category) return false;
      return locationSimilarity(input.location, issue.location) >= 0.6;
    });

    if (priorAtSamePlace.length > 0) {
      const historyValue = clamp01(
        priorAtSamePlace.length / PRIORITY.recurrenceSaturation,
      );
      if (historyValue > value) value = historyValue;
      reasons.push({
        code: "HISTORY_AT_LOCATION",
        message: `${priorAtSamePlace.length} earlier report${
          priorAtSamePlace.length === 1 ? "" : "s"
        } of the same kind at this location.`,
        impact: round(historyValue * 100 * PRIORITY_WEIGHTS.recurrence, 1),
      });
    }
  }

  return { value: clamp01(value), reasons };
}

/** Crowd corroboration: other students confirming the same report. */
export function assessCorroboration(input: IssueInput): FactorAssessment {
  const confirmations = Math.max(0, input.confirmations ?? 0);
  const reasons: Reason[] = [];

  let value = clamp01(confirmations / PRIORITY.corroborationSaturation);

  if (confirmations > 0) {
    reasons.push({
      code: "CONFIRMED_BY_OTHERS",
      message: `${confirmations} other report${
        confirmations === 1 ? "" : "s"
      } confirm this problem.`,
      impact: round(value * 100 * PRIORITY_WEIGHTS.corroboration, 1),
    });
  }

  // A photo is weak but real evidence that the report is genuine.
  if (input.hasImage) {
    value = clamp01(value + 0.2);
    reasons.push({
      code: "PHOTO_ATTACHED",
      message: "A photograph was attached as evidence.",
      impact: round(0.2 * 100 * PRIORITY_WEIGHTS.corroboration, 1),
    });
  }

  return { value, reasons };
}

/* ----------------------------------------------------------------------------
 * The model
 * ------------------------------------------------------------------------- */

export interface PriorityOptions {
  /** Prior issues used for the recurrence factor. Safe to omit. */
  history?: ExistingIssue[];
  /** Injectable clock, so tests are not time-dependent. */
  now?: Date;
  /** Recorded in the result when an LLM contributed. */
  engine?: SuggestionEngine;
  /**
   * Optional language-model opinion. It can raise the score by up to 8 points
   * but can never lower it, and can never clear a safety flag - the model is
   * allowed to notice danger we missed, not to argue danger away.
   */
  llmUrgencyHint?: { urgency: number; rationale?: string } | null;
}

/** Map a 0..100 score to a priority band. */
export function scoreToPriority(score: number): IssuePriority {
  for (const band of PRIORITY_BANDS) {
    if (score >= band.min) return band.priority;
  }
  return "Low";
}

const PRIORITY_ORDER: IssuePriority[] = ["Low", "Medium", "High", "Critical"];

/** True when `a` is at least as urgent as `b`. */
export function priorityAtLeast(a: IssuePriority, b: IssuePriority): boolean {
  return PRIORITY_ORDER.indexOf(a) >= PRIORITY_ORDER.indexOf(b);
}

/**
 * Recommend a priority with a full explanation.
 *
 * Deterministic and synchronous: given the same input and clock it always
 * returns the same answer, which is what makes it testable and what makes the
 * explanation trustworthy.
 */
export function recommendPriority(
  input: IssueInput,
  options: PriorityOptions = {},
): PrioritySuggestion {
  const now = options.now ?? new Date();
  const history = options.history ?? [];
  const text = normalizeForClassification(`${input.title} ${input.description}`);
  const location = normalizeForClassification(input.location ?? "");

  const assessments: Record<PriorityFactorKey, FactorAssessment> = {
    safetyRisk: assessSafety(text),
    peopleAffected: assessPeopleAffected(text, location),
    activityDisruption: assessDisruption(text),
    recurrence: assessRecurrence(text, input, history),
    timeElapsed: assessTimeElapsed(input.reportedAt, now, text),
    corroboration: assessCorroboration(input),
  };

  const factors: PriorityFactor[] = (
    Object.keys(PRIORITY_WEIGHTS) as PriorityFactorKey[]
  ).map((key) => {
    const weight = PRIORITY_WEIGHTS[key];
    const { value, reasons } = assessments[key];
    return {
      key,
      label: PRIORITY_LABELS[key],
      value: round(value, 3),
      weight,
      contribution: round(value * weight * 100, 2),
      reasons,
    };
  });

  let score = round(
    factors.reduce((sum, factor) => sum + factor.contribution, 0),
    2,
  );

  const reasons: Reason[] = factors
    .flatMap((factor) => factor.reasons)
    .sort((a, b) => Math.abs(b.impact) - Math.abs(a.impact));

  // A language model may add urgency it can justify, never remove it.
  if (options.llmUrgencyHint) {
    const hinted = clamp01(options.llmUrgencyHint.urgency) * 100;
    if (hinted > score) {
      const lift = Math.min(8, round(hinted - score, 2));
      score = round(score + lift, 2);
      reasons.unshift({
        code: "LLM_URGENCY_LIFT",
        message:
          options.llmUrgencyHint.rationale?.trim() ||
          "The language model judged this more urgent than the keyword factors alone.",
        impact: lift,
      });
    }
  }

  const safety = assessments.safetyRisk.value;
  const requiresHumanReview = safety >= PRIORITY.safetyCriticalThreshold;

  let priority = scoreToPriority(score);
  let safetyFloorApplied: PrioritySuggestion["safetyFloorApplied"];

  // Hard floor: a safety-critical issue is never filed below High.
  if (requiresHumanReview && !priorityAtLeast(priority, PRIORITY.safetyFloor)) {
    safetyFloorApplied = { from: priority, to: PRIORITY.safetyFloor };
    priority = PRIORITY.safetyFloor;
    reasons.unshift({
      code: "SAFETY_FLOOR_APPLIED",
      message: `Raised to ${PRIORITY.safetyFloor} because the report describes a safety hazard. Safety reports are never filed below ${PRIORITY.safetyFloor}.`,
      impact: 0,
    });
  }

  // Activity floor: an exam or placement drive being blocked right now cannot
  // wait in a Medium queue, even with no hazard and a small audience.
  const disruption = assessments.activityDisruption.value;
  if (
    disruption >= PRIORITY.activityCriticalThreshold &&
    !priorityAtLeast(priority, PRIORITY.activityFloor)
  ) {
    safetyFloorApplied = { from: priority, to: PRIORITY.activityFloor };
    priority = PRIORITY.activityFloor;
    reasons.unshift({
      code: "ACTIVITY_FLOOR_APPLIED",
      message: `Raised to ${PRIORITY.activityFloor} because the report describes an examination or scheduled activity being disrupted right now.`,
      impact: 0,
    });
  }

  // Unmistakable hazards go straight to Critical.
  if (safety >= PRIORITY.severeHazardThreshold && priority !== "Critical") {
    safetyFloorApplied = { from: priority, to: "Critical" };
    priority = "Critical";
    reasons.unshift({
      code: "SEVERE_HAZARD",
      message:
        "Escalated to Critical: the report describes an immediate danger to people.",
      impact: 0,
    });
  }

  if (requiresHumanReview) {
    reasons.unshift({
      code: "HUMAN_REVIEW_REQUIRED",
      message:
        "Flagged for prompt human review. This recommendation must not be used to close or downgrade the report automatically.",
      impact: 0,
    });
  }

  return {
    priority,
    score,
    confidence: priorityConfidence(factors, safety),
    engine: options.engine ?? "rules",
    factors: [...factors].sort((a, b) => b.contribution - a.contribution),
    reasons: reasons.slice(0, 6),
    requiresHumanReview,
    safetyFloorApplied,
  };
}

/**
 * Confidence in the priority recommendation.
 *
 * High when a few factors clearly dominate; lower when every factor sits in
 * the middle, which is genuinely the ambiguous case. A strong safety signal
 * always makes us confident, because that path is rule-driven, not inferred.
 */
function priorityConfidence(factors: PriorityFactor[], safety: number): number {
  if (safety >= PRIORITY.safetyCriticalThreshold) return 0.92;

  const values = factors.map((f) => f.value);
  const evidenced = values.filter((v) => v > 0.1).length;
  const peak = Math.max(...values, 0);

  if (evidenced === 0) return 0.4;
  const spread = peak - mean(values);
  return round(clamp01(0.5 + 0.3 * peak + 0.4 * spread), 3);
}

/* ----------------------------------------------------------------------------
 * Helpers
 * ------------------------------------------------------------------------- */

/**
 * Word-boundary-aware phrase test, tolerant of a plural on the final word.
 *
 * The plural allowance matters more than it looks: the golden set included
 * "cockroaches are seen near the food counter", and a strict match on the
 * lexicon term "cockroach" silently failed to flag a genuine hygiene hazard.
 * Matching an optional "s"/"es" suffix fixes a whole class of such misses
 * without the false positives a general stemmer would introduce here.
 */
function includesPhrase(haystack: string, phrase: string): boolean {
  const escaped = phrase.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  if (!escaped) return false;
  return new RegExp(`\\b${escaped}(?:es|s)?\\b`).test(haystack);
}

function mean(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

function capitalize(text: string): string {
  return text.length === 0 ? text : text[0]!.toUpperCase() + text.slice(1);
}

function formatAge(hours: number): string {
  if (hours < 48) return `${Math.round(hours)} hours`;
  return `${Math.round(hours / 24)} days`;
}
