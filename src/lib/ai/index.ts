/**
 * Public surface of the CampusFix AI module.
 *
 * Member 1, 2 and 3: import from `@/lib/ai` and from `@/types/ai`. Nothing
 * outside this module should reach into `lib/ai/providers/` or
 * `lib/ai/http/` - those are internals and may change.
 *
 * Quick map:
 *   analyzeIssue        full analysis (category + priority + department + duplicates)
 *   analyzeIssueSync    the same, guaranteed offline and synchronous
 *   categorizeWithRules category only, no await, no network
 *   recommendPriority   explainable priority with the factor breakdown
 *   suggestDepartment   routing with an explanation
 *   findDuplicates      ranked duplicate candidates with per-signal scores
 *   buildInsights       dashboard analytics over issue rows
 */

/* -- Orchestration -------------------------------------------------------- */
export {
  analyzeIssue,
  analyzeIssueSync,
  clearAnalysisCache,
  getProvider,
  setProvider,
  type AnalyzeOptions,
} from "./analyze";

/* -- Individual engines --------------------------------------------------- */
export {
  categorizeWithRules,
  reconcileCategory,
  ruleConfidence,
  scoreWithRules,
  type RuleResult,
  type RuleScore,
} from "./categorize";

export {
  assessCorroboration,
  assessDisruption,
  assessPeopleAffected,
  assessRecurrence,
  assessSafety,
  assessTimeElapsed,
  priorityAtLeast,
  recommendPriority,
  scoreToPriority,
  type PriorityOptions,
} from "./priority";

export { suggestDepartment, type DepartmentOptions } from "./department";

export { assessFrequency, frequencyScore } from "./frequency";
export { deriveScores } from "./scores";
export { assessSpam, looksLikeMash, type SpamOptions } from "./spam";

export {
  findDuplicates,
  selectCandidates,
  type DuplicateOptions,
} from "./duplicates";

export {
  buildInsights,
  buildNarrative,
  findAgingAlerts,
  findHotspots,
  hotspotFilterFor,
  statsByCategory,
  statsByDepartment,
} from "./insights";

/* -- Configuration (read-only; tune values in config.ts) ------------------ */
export {
  AI_MODULE_VERSION,
  API_LIMITS,
  CATEGORIZATION,
  DUPLICATES,
  DUPLICATE_WEIGHTS,
  INSIGHTS,
  isLlmEnabled,
  LLM,
  PRIORITY,
  PRIORITY_BANDS,
  PRIORITY_LABELS,
  PRIORITY_SLA_HOURS,
  PRIORITY_WEIGHTS,
  readAiEnv,
} from "./config";

/* -- Taxonomy (useful for building filter dropdowns) ---------------------- */
export {
  ASSET_SYNONYMS,
  CATEGORY_TO_DEPARTMENT,
  LOCATION_SYNONYMS,
} from "./taxonomy";

/* -- Auth seam (Member 3 wires this up) ----------------------------------- */
export {
  canReadInsights,
  canUseAiSuggestions,
  resetAuthResolver,
  setAuthResolver,
  type AuthContext,
  type AuthResolver,
  type UserRole,
} from "./http/auth-adapter";

/* -- Everything type-shaped ----------------------------------------------- */
export type {
  AgingAlert,
  AnalysisMeta,
  AnalysisScores,
  FrequencyReport,
  NamedScore,
  SpamAssessment,
  SpamSuspicion,
  CategoryStat,
  CategorySuggestion,
  Department,
  DepartmentStat,
  DepartmentSuggestion,
  DuplicateMatch,
  DuplicateReport,
  DuplicateSignals,
  DuplicateVerdict,
  ExistingIssue,
  Hotspot,
  InsightsIssueRow,
  InsightsReport,
  IssueAnalysis,
  IssueCategory,
  IssueInput,
  IssuePriority,
  IssueStatus,
  PriorityFactor,
  PriorityFactorKey,
  PrioritySuggestion,
  Reason,
  SuggestionEngine,
} from "@/types/ai";

export {
  DEPARTMENTS,
  ISSUE_CATEGORIES,
  ISSUE_PRIORITIES,
  ISSUE_STATUSES,
} from "@/types/ai";
