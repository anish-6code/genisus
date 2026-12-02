/**
 * The orchestrator: one call that returns everything the UI needs.
 *
 * `analyzeIssue` is the single entry point Member 1 and Member 3 use. It runs
 * the rule engines first, asks the language model in parallel with duplicate
 * detection, reconciles, and returns a complete, explained analysis.
 *
 * Failure policy, stated once and enforced here:
 *   - the rule engines cannot fail, so an analysis always comes back;
 *   - the model is optional and bounded by a timeout and circuit breaker;
 *   - every degradation is recorded in `meta.degradations` rather than hidden,
 *     so the demo can honestly show "AI unavailable - rules in use".
 */

import { AI_MODULE_VERSION, LLM, isLlmEnabled } from "./config";
import { hashKey, TtlCache } from "./cache";
import { categorizeWithRules, reconcileCategory, scoreWithRules } from "./categorize";
import { suggestDepartment } from "./department";
import { findDuplicates } from "./duplicates";
import { assessFrequency } from "./frequency";
import { deriveScores } from "./scores";
import { assessSpam } from "./spam";
import { recommendPriority } from "./priority";
import { GeminiProvider } from "./providers/gemini";
import { NullProvider, type LlmProvider } from "./providers/provider";
import type { LlmClassification } from "./providers/prompt";
import type {
  AnalysisMeta,
  ExistingIssue,
  IssueAnalysis,
  IssueInput,
  SuggestionEngine,
} from "@/types/ai";
import { round } from "@/lib/similarity/metrics";

/* ----------------------------------------------------------------------------
 * Module-level singletons
 * ------------------------------------------------------------------------- */

let providerInstance: LlmProvider | null = null;

/** The active provider. Lazily built so importing this module reads no env. */
export function getProvider(): LlmProvider {
  if (!providerInstance) {
    providerInstance = isLlmEnabled() ? new GeminiProvider() : new NullProvider();
  }
  return providerInstance;
}

/** Override the provider - used by tests and by the offline eval harness. */
export function setProvider(provider: LlmProvider | null): void {
  providerInstance = provider;
}

const analysisCache = new TtlCache<IssueAnalysis>(LLM.cacheSize, LLM.cacheTtlMs);

/** Exposed so tests can assert cache behaviour explicitly. */
export function clearAnalysisCache(): void {
  analysisCache.clear();
}

/* ----------------------------------------------------------------------------
 * Options
 * ------------------------------------------------------------------------- */

export interface AnalyzeOptions {
  /** Unresolved issues to compare against for duplicate detection. */
  existingIssues?: ExistingIssue[];
  /** Set false to force pure rule mode for this single call. */
  useLlm?: boolean;
  /** Injectable clock for deterministic tests. */
  now?: Date;
  /** Skip the cache for this call. */
  skipCache?: boolean;
  /** Provider override for one call, mainly for tests. */
  provider?: LlmProvider;
}

/* ----------------------------------------------------------------------------
 * Main entry point
 * ------------------------------------------------------------------------- */

/**
 * Produce a full analysis of one issue: category, priority, department and
 * possible duplicates, each with its own explanation.
 */
export async function analyzeIssue(
  input: IssueInput,
  options: AnalyzeOptions = {},
): Promise<IssueAnalysis> {
  const started = Date.now();
  const now = options.now ?? new Date();
  const existing = options.existingIssues ?? [];
  const degradations: string[] = [];

  const cacheKey = hashKey(
    "analysis:v1",
    input.title,
    input.description,
    input.location,
    input.category,
    input.confirmations ?? 0,
    input.hasImage ? 1 : 0,
    input.reporterId ?? "",
    // Candidate set identity: a new comparable issue must invalidate the entry.
    existing.length,
    existing.map((e) => e.id).join(","),
  );

  if (!options.skipCache) {
    const cached = analysisCache.get(cacheKey, started);
    if (cached) {
      return {
        ...cached,
        meta: { ...cached.meta, cached: true, durationMs: Date.now() - started },
      };
    }
  }

  // ---- Stage 1: rules. Synchronous, cannot fail. ---------------------------
  const ruleResult = scoreWithRules(input);
  const ruleCategory = categorizeWithRules(input);

  // ---- Stage 2: the model and duplicate detection, concurrently. ----------
  const provider = options.provider ?? getProvider();
  const wantLlm = options.useLlm !== false && provider.isAvailable();

  const llmPromise: Promise<LlmClassification | null> = wantLlm
    ? provider.classify(input).catch(() => null)
    : Promise.resolve(null);

  // Duplicate detection is pure CPU work, so starting it before awaiting the
  // network call costs nothing and removes it from the critical path.
  const duplicates = findDuplicates(input, existing, { now });

  const llm = await llmPromise;

  if (wantLlm && !llm) degradations.push("llm_unavailable");
  if (!wantLlm && isLlmEnabled()) degradations.push("llm_circuit_open");
  if (!isLlmEnabled()) degradations.push("llm_not_configured");

  // ---- Stage 3: reconcile. ------------------------------------------------
  const category = reconcileCategory(
    ruleCategory,
    ruleResult.margin,
    llm ? { category: llm.category, confidence: llm.confidence, rationale: llm.rationale } : null,
    wantLlm && !llm,
  );

  // Corroboration from confirmed-looking duplicates feeds the priority model:
  // several students reporting the same thing is real evidence of impact.
  const corroborating = duplicates.matches.filter(
    (m) => m.verdict === "likely_duplicate",
  ).length;

  const priority = recommendPriority(
    {
      ...input,
      category: category.category,
      confirmations: (input.confirmations ?? 0) + corroborating,
    },
    {
      history: existing,
      now,
      engine: llm ? "hybrid" : wantLlm ? "llm-unavailable" : "rules",
      llmUrgencyHint: llm ? { urgency: llm.urgency, rationale: llm.safetyNote || llm.rationale } : null,
    },
  );

  const department = suggestDepartment(input, category.category, {
    engine: llm?.department ? "hybrid" : "rules",
    llmDepartment: llm?.department ?? null,
  });

  const frequency = assessFrequency(input, category.category, existing, now);
  const scores = deriveScores(priority, frequency);
  const spam = assessSpam(input, {
    existing,
    now,
    hasCampusVocabulary: category.category !== "Other",
    safetyValue: scores.safetyRisk.score / 100,
  });

  const meta: AnalysisMeta = {
    engine: overallEngine(category.engine, Boolean(llm), wantLlm),
    durationMs: Date.now() - started,
    cached: false,
    degradations,
    version: AI_MODULE_VERSION,
  };

  const analysis: IssueAnalysis = {
    category,
    priority,
    department,
    duplicates,
    scores,
    frequency,
    spam,
    summary: buildSummary(category.category, priority, department.department, duplicates, spam),
    meta,
  };

  if (!options.skipCache) analysisCache.set(cacheKey, analysis, started);
  return analysis;
}

/**
 * Synchronous, guaranteed-offline analysis.
 *
 * Useful in three places: the eval harness, the seed script, and any code path
 * that must not await a network call. Produces the same shape as
 * `analyzeIssue` so callers are interchangeable.
 */
export function analyzeIssueSync(
  input: IssueInput,
  options: Omit<AnalyzeOptions, "useLlm" | "provider"> = {},
): IssueAnalysis {
  const started = Date.now();
  const now = options.now ?? new Date();
  const existing = options.existingIssues ?? [];

  const category = categorizeWithRules(input);
  const duplicates = findDuplicates(input, existing, { now });
  const corroborating = duplicates.matches.filter(
    (m) => m.verdict === "likely_duplicate",
  ).length;

  const priority = recommendPriority(
    {
      ...input,
      category: category.category,
      confirmations: (input.confirmations ?? 0) + corroborating,
    },
    { history: existing, now, engine: "rules" },
  );

  const department = suggestDepartment(input, category.category);
  const frequency = assessFrequency(input, category.category, existing, now);
  const scores = deriveScores(priority, frequency);
  const spam = assessSpam(input, {
    existing,
    now,
    hasCampusVocabulary: category.category !== "Other",
    safetyValue: scores.safetyRisk.score / 100,
  });

  return {
    category,
    priority,
    department,
    duplicates,
    scores,
    frequency,
    spam,
    summary: buildSummary(category.category, priority, department.department, duplicates, spam),
    meta: {
      engine: "rules",
      durationMs: Date.now() - started,
      cached: false,
      degradations: ["rules_only_mode"],
      version: AI_MODULE_VERSION,
    },
  };
}

/* ----------------------------------------------------------------------------
 * Summary text
 * ------------------------------------------------------------------------- */

/**
 * The paragraph shown at the top of the admin issue drawer.
 *
 * Written to be defensible: it names the recommendation, the single strongest
 * reason, and the duplicate situation, and it says plainly when confidence is
 * low rather than projecting false certainty.
 */
function buildSummary(
  category: string,
  priority: IssueAnalysis["priority"],
  department: string,
  duplicates: IssueAnalysis["duplicates"],
  spam: IssueAnalysis["spam"],
): string {
  const parts: string[] = [];

  parts.push(
    `Classified as ${category} and recommended ${priority.priority} priority (score ${round(priority.score, 1)}/100), routed to ${department}.`,
  );

  const topReason = priority.reasons.find((r) => r.impact > 0);
  if (topReason) parts.push(topReason.message);

  if (priority.requiresHumanReview) {
    parts.push(
      "This report mentions a possible safety hazard and is flagged for prompt human review.",
    );
  }

  if (spam.requiresAdminAttention) {
    const level = spam.suspicion === "high" ? "high" : "moderate";
    parts.push(
      `Spam suspicion is ${level}: ${spam.flags[0]?.message ?? "see the flags"} This is advisory; the report has not been rejected.`,
    );
  }

  const likely = duplicates.matches.filter((m) => m.verdict === "likely_duplicate");
  const possible = duplicates.matches.filter((m) => m.verdict === "possible_duplicate");

  if (likely.length > 0) {
    parts.push(
      `${likely.length} existing report${likely.length === 1 ? "" : "s"} look${
        likely.length === 1 ? "s" : ""
      } like the same problem and need${likely.length === 1 ? "s" : ""} your confirmation before linking.`,
    );
  } else if (possible.length > 0) {
    parts.push(
      `${possible.length} existing report${possible.length === 1 ? "" : "s"} may be related - worth a glance.`,
    );
  } else if (duplicates.comparedCount > 0) {
    parts.push(
      `Checked against ${duplicates.comparedCount} open report${
        duplicates.comparedCount === 1 ? "" : "s"
      }; no duplicate found.`,
    );
  }

  return parts.join(" ");
}

/** Collapse the per-suggestion engines into one honest overall label. */
function overallEngine(
  categoryEngine: SuggestionEngine,
  llmAnswered: boolean,
  llmAttempted: boolean,
): SuggestionEngine {
  if (llmAnswered) return "hybrid";
  if (llmAttempted) return "llm-unavailable";
  return categoryEngine === "llm-unavailable" ? "llm-unavailable" : "rules";
}
