/**
 * Issue categorization (PS 9 section 5.B).
 *
 * Two independent classifiers, reconciled:
 *
 *   1. A deterministic lexicon scorer. Fast, free, offline, fully explainable,
 *      and tuned on campus vocabulary. It is the default, not the fallback.
 *   2. An optional language model. Better at paraphrase and at reports with no
 *      keyword at all ("the thing above the board stopped projecting").
 *
 * When both run we reconcile rather than blindly preferring one. Agreement
 * raises confidence; disagreement is *reported* to the admin instead of being
 * hidden, which is both more honest and more useful than a single number.
 */

import { CATEGORIZATION } from "./config";
import {
  CATEGORY_LEXICON,
  FAULT_INTENSIFIERS,
  type LexiconEntry,
} from "./taxonomy";
import {
  ISSUE_CATEGORIES,
  type CategorySuggestion,
  type IssueCategory,
  type IssueInput,
  type Reason,
  type SuggestionEngine,
} from "@/types/ai";
import { clamp01, round } from "@/lib/similarity/metrics";
import { normalizeForClassification } from "@/lib/similarity/normalize";

/* ----------------------------------------------------------------------------
 * Location priors
 * ------------------------------------------------------------------------- */

/**
 * Where an issue was reported shifts which category is plausible. A complaint
 * from a washroom is far more likely to be hygiene or plumbing than
 * networking. These are nudges, not decisions.
 */
const LOCATION_PRIORS: Array<{
  keywords: string[];
  categories: Partial<Record<IssueCategory, number>>;
}> = [
  {
    keywords: ["washroom", "toilet", "restroom", "bathroom", "urinal"],
    categories: { "Cleanliness and Hygiene": 1.0, Plumbing: 0.9 },
  },
  {
    keywords: ["canteen", "mess", "cafeteria", "food court", "dining"],
    categories: { "Cleanliness and Hygiene": 0.9, Plumbing: 0.4 },
  },
  {
    keywords: ["lab", "laboratory", "workshop"],
    categories: { "Classroom Equipment": 0.9, Electrical: 0.3 },
  },
  {
    keywords: ["classroom", "class room", "lecture hall", "seminar hall", "exam hall"],
    categories: { "Classroom Equipment": 0.8, Electrical: 0.3 },
  },
  {
    keywords: ["library", "reading room"],
    categories: { "Internet and Connectivity": 0.5, Electrical: 0.3 },
  },
  {
    keywords: ["hostel", "mess", "room"],
    categories: { Plumbing: 0.6, Electrical: 0.4 },
  },
  {
    keywords: ["parking", "road", "ground", "gate", "corridor", "staircase"],
    categories: { Infrastructure: 0.8 },
  },
];

/* ----------------------------------------------------------------------------
 * Rule-based scoring
 * ------------------------------------------------------------------------- */

export interface RuleScore {
  category: IssueCategory;
  score: number;
  matched: Array<{ term: string; weight: number }>;
}

export interface RuleResult {
  /** All categories, highest score first. */
  ranked: RuleScore[];
  winner: RuleScore;
  runnerUp: RuleScore | null;
  /** winner.score - runnerUp.score */
  margin: number;
  reasons: Reason[];
}

/**
 * Count word-boundary-aware occurrences of a phrase, tolerating a plural on
 * the final word.
 *
 * The plural allowance was added after the evaluation harness showed
 * "two benches in the last row are broken" matching no lexicon term at all,
 * because the dictionary only held "bench". Classification runs on the lighter
 * normalisation pipeline, which deliberately does not collapse synonyms, so
 * the tolerance has to live here.
 */
function countPhrase(haystack: string, phrase: string): number {
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  // Phrases ending in a space (e.g. "no ") must not demand a trailing boundary.
  const trailing = /\s$/.test(phrase);
  const suffix = trailing ? "" : "(?:es|s)?\\b";
  const matches = haystack.match(new RegExp(`\\b${escaped}${suffix}`, "g"));
  return matches ? matches.length : 0;
}

/**
 * True when a fault intensifier sits close to the matched term, e.g.
 * "projector is not working" or "no water in the tap". Such phrasing confirms
 * the term describes a fault rather than passing context.
 */
function hasNearbyIntensifier(haystack: string, term: string): boolean {
  const index = haystack.indexOf(term);
  if (index < 0) return false;
  const window = haystack.slice(
    Math.max(0, index - 30),
    Math.min(haystack.length, index + term.length + 30),
  );
  return FAULT_INTENSIFIERS.some((marker) => window.includes(marker));
}

/**
 * Score every category against the text with the lexicon.
 *
 * Scoring choices worth knowing:
 *  - A term in the *title* counts 1.6x, because students put the real problem
 *    in the title and pad the description with context.
 *  - Repeat mentions add a diminishing amount (sqrt), so a rant that says
 *    "water" nine times cannot out-vote a precise one-line report.
 *  - A nearby fault intensifier adds 25%, confirming the term is the fault.
 */
export function scoreWithRules(input: IssueInput): RuleResult {
  const title = normalizeForClassification(input.title);
  const description = normalizeForClassification(input.description);
  const location = normalizeForClassification(input.location ?? "");
  const haystack = `${title} ${description}`;

  const reasons: Reason[] = [];
  const ranked: RuleScore[] = [];

  for (const category of ISSUE_CATEGORIES) {
    const lexicon: LexiconEntry[] = CATEGORY_LEXICON[category];
    let score = 0;
    const matched: Array<{ term: string; weight: number }> = [];

    for (const { term, weight } of lexicon) {
      const inTitle = countPhrase(title, term);
      const inBody = countPhrase(description, term);
      const total = inTitle + inBody;
      if (total === 0) continue;

      // Diminishing returns on repetition.
      let contribution = weight * Math.sqrt(total);
      // Title mentions are stronger evidence.
      if (inTitle > 0) contribution *= 1.6;
      // Nearby "not working" / "broken" confirms a fault reading.
      if (hasNearbyIntensifier(haystack, term)) contribution *= 1.25;

      score += contribution;
      matched.push({ term, weight: round(contribution, 2) });
    }

    ranked.push({ category, score: round(score, 3), matched });
  }

  // Location priors.
  if (location) {
    for (const prior of LOCATION_PRIORS) {
      if (!prior.keywords.some((k) => location.includes(k))) continue;
      for (const [category, strength] of Object.entries(prior.categories)) {
        const entry = ranked.find((r) => r.category === category);
        if (!entry || !strength) continue;
        // A prior only helps a category the text already supports at all;
        // otherwise a washroom complaint about wifi would drift to plumbing.
        if (entry.score <= 0) continue;
        const bonus = strength * CATEGORIZATION.locationPriorWeight;
        entry.score = round(entry.score + bonus, 3);
        entry.matched.push({ term: `location:${location}`, weight: round(bonus, 2) });
      }
    }
  }

  // The student's own choice is a weak prior, applied the same way.
  if (input.category) {
    const entry = ranked.find((r) => r.category === input.category);
    if (entry) {
      entry.score = round(entry.score + CATEGORIZATION.studentPickBonus, 3);
      entry.matched.push({
        term: "reporter selection",
        weight: CATEGORIZATION.studentPickBonus,
      });
    }
  }

  ranked.sort((a, b) => b.score - a.score);

  // "Other" must never win on score, only by elimination.
  const scored = ranked.filter((r) => r.category !== "Other");
  const winner = scored[0] ?? { category: "Other" as IssueCategory, score: 0, matched: [] };
  const runnerUp = scored[1] ?? null;
  const margin = round(winner.score - (runnerUp?.score ?? 0), 3);

  if (winner.score >= CATEGORIZATION.minRuleScore) {
    const evidence = winner.matched
      .filter((m) => !m.term.startsWith("location:"))
      .sort((a, b) => b.weight - a.weight)
      .slice(0, 4)
      .map((m) => m.term);
    reasons.push({
      code: "LEXICON_MATCH",
      message:
        evidence.length > 0
          ? `Report mentions ${evidence.map((e) => `"${e}"`).join(", ")}, which maps to ${winner.category}.`
          : `Wording is consistent with ${winner.category}.`,
      impact: winner.score,
      evidence,
    });

    if (runnerUp && margin < CATEGORIZATION.decisiveMargin && runnerUp.score > 0) {
      reasons.push({
        code: "CLOSE_SECOND",
        message: `${runnerUp.category} is a close alternative - the report touches both areas.`,
        impact: -round(CATEGORIZATION.decisiveMargin - margin, 2),
      });
    }
  } else {
    reasons.push({
      code: "NO_STRONG_SIGNAL",
      message:
        "No recognised campus keyword was found, so this needs a human to categorise it.",
      impact: 0,
    });
  }

  return { ranked, winner, runnerUp, margin, reasons };
}

/* ----------------------------------------------------------------------------
 * Confidence
 * ------------------------------------------------------------------------- */

/**
 * Map a raw lexicon score and margin to a calibrated 0..1 confidence.
 *
 * Two independent things must both hold for high confidence: the absolute
 * evidence has to be substantial (`score`) and the decision has to be clear
 * (`margin`). A report matching three plumbing terms and three electrical
 * terms scores high but decides nothing, and should not read as confident.
 */
export function ruleConfidence(score: number, margin: number): number {
  if (score < CATEGORIZATION.minRuleScore) return CATEGORIZATION.fallbackConfidence;
  // Saturating curves, so one very long report cannot reach certainty alone.
  const evidence = 1 - Math.exp(-score / 6);
  const decisiveness = 1 - Math.exp(-margin / CATEGORIZATION.decisiveMargin);
  return clamp01(0.35 + 0.4 * evidence + 0.25 * decisiveness);
}

/* ----------------------------------------------------------------------------
 * Public entry points
 * ------------------------------------------------------------------------- */

/** Pure rule-based categorization. Always available, never throws, never awaits. */
export function categorizeWithRules(input: IssueInput): CategorySuggestion {
  const result = scoreWithRules(input);
  const decided = result.winner.score >= CATEGORIZATION.minRuleScore;
  const category: IssueCategory = decided ? result.winner.category : "Other";

  const alternatives = result.ranked
    .filter((r) => r.category !== category && r.score > 0 && r.category !== "Other")
    .slice(0, 3)
    .map((r) => ({
      category: r.category,
      confidence: round(ruleConfidence(r.score, 0) * 0.8, 3),
    }));

  return {
    category,
    confidence: round(ruleConfidence(result.winner.score, result.margin), 3),
    engine: "rules",
    reasons: result.reasons,
    alternatives,
  };
}

/**
 * Reconcile the rule engine with a language-model opinion.
 *
 * Policy:
 *  - Agreement: keep the category, lift confidence (two independent methods).
 *  - Rules decisive (large margin): keep rules, record the disagreement so the
 *    admin can see the model argued otherwise.
 *  - Rules weak or undecided: take the model's category, since paraphrase is
 *    exactly where a lexicon fails - but cap confidence, because we have one
 *    unverified opinion rather than two agreeing ones.
 */
export function reconcileCategory(
  rules: CategorySuggestion,
  ruleMargin: number,
  llm: { category: IssueCategory; confidence: number; rationale?: string } | null,
  llmFailed: boolean,
): CategorySuggestion {
  if (!llm) {
    const engine: SuggestionEngine = llmFailed ? "llm-unavailable" : "rules";
    return { ...rules, engine };
  }

  if (llm.category === rules.category) {
    return {
      ...rules,
      engine: "hybrid",
      confidence: round(clamp01(Math.max(rules.confidence, 0.6) + 0.22), 3),
      reasons: [
        ...rules.reasons,
        {
          code: "LLM_AGREES",
          message: `The language model independently chose ${llm.category}.`,
          impact: 0.2,
        },
      ],
    };
  }

  const rulesWin =
    rules.category !== "Other" && ruleMargin >= CATEGORIZATION.rulesOverrideMargin;

  if (rulesWin) {
    return {
      ...rules,
      engine: "hybrid",
      confidence: round(clamp01(rules.confidence - 0.1), 3),
      reasons: [
        ...rules.reasons,
        {
          code: "LLM_DISAGREES",
          message: `The language model suggested ${llm.category}; campus keyword rules were clearer, so ${rules.category} was kept.`,
          impact: -0.1,
        },
      ],
      disagreement: {
        rules: rules.category,
        llm: llm.category,
        resolvedBy: "rules",
      },
    };
  }

  const reasons: Reason[] = [
    {
      code: "LLM_CLASSIFIED",
      message:
        llm.rationale?.trim() ||
        `The language model read this as ${llm.category}.`,
      impact: 0.3,
    },
  ];
  if (rules.category !== "Other") {
    reasons.push({
      code: "RULES_WEAKER",
      message: `Keyword rules leaned towards ${rules.category} but not decisively.`,
      impact: -0.1,
    });
  }

  return {
    category: llm.category,
    confidence: round(clamp01(Math.min(llm.confidence, 0.82)), 3),
    engine: "hybrid",
    reasons,
    alternatives:
      rules.category !== "Other"
        ? [{ category: rules.category, confidence: rules.confidence }]
        : rules.alternatives,
    disagreement:
      rules.category !== "Other"
        ? { rules: rules.category, llm: llm.category, resolvedBy: "llm" }
        : undefined,
  };
}
