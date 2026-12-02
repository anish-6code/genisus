/**
 * CampusFix - shared AI contract types.
 * Owner: Member 4 (AI Intelligence & Testing).
 *
 * This file is the single source of truth for every AI-shaped payload that
 * crosses a module boundary. Member 1 (student portal), Member 2 (admin
 * dashboard) and Member 3 (backend) import from here instead of redeclaring
 * shapes locally, so a change to the contract is a compile error rather than a
 * runtime surprise during the demo.
 *
 * Design rules baked into these types:
 *  1. Every AI output is a *suggestion*. Nothing here can close, delete or
 *     silently merge an issue - the administrator always decides.
 *  2. Every suggestion carries its own explanation and confidence, because
 *     "explainable recommendations" is one of the five PS 9 differentiators.
 *  3. Every suggestion records which engine produced it, so the UI can be
 *     honest when the LLM was unavailable and the rule engine did the work.
 */

/* ----------------------------------------------------------------------------
 * Enumerations - must stay in sync with the Postgres CHECK constraints
 * ------------------------------------------------------------------------- */

/** Issue categories exactly as listed in PS 9 section 5.B. */
export const ISSUE_CATEGORIES = [
  "Electrical",
  "Plumbing",
  "Classroom Equipment",
  "Infrastructure",
  "Cleanliness and Hygiene",
  "Internet and Connectivity",
  "Other",
] as const;
export type IssueCategory = (typeof ISSUE_CATEGORIES)[number];

/** Priority bands from PS 9 section 5.D. */
export const ISSUE_PRIORITIES = ["Low", "Medium", "High", "Critical"] as const;
export type IssuePriority = (typeof ISSUE_PRIORITIES)[number];

/** Status workflow from PS 9 section 5.F. */
export const ISSUE_STATUSES = [
  "Reported",
  "Assigned",
  "In Progress",
  "Resolved",
] as const;
export type IssueStatus = (typeof ISSUE_STATUSES)[number];

/** Maintenance departments that can own an issue. */
export const DEPARTMENTS = [
  "Electrical Maintenance",
  "Plumbing and Water Supply",
  "IT and Networking",
  "Civil and Infrastructure",
  "Housekeeping and Sanitation",
  "Lab and Equipment Support",
  "Campus Administration",
] as const;
export type Department = (typeof DEPARTMENTS)[number];

/** Which engine produced a suggestion. Surfaced in the UI for honesty. */
export type SuggestionEngine =
  | "rules" // deterministic lexicon + heuristics, always available
  | "llm" // language model answered and was accepted
  | "hybrid" // both ran and were reconciled
  | "llm-unavailable"; // LLM was attempted and failed; rules answered

/* ----------------------------------------------------------------------------
 * Explanations
 * ------------------------------------------------------------------------- */

/**
 * One human-readable reason behind a suggestion.
 * `impact` lets the admin UI sort reasons by how much they mattered and render
 * positive and negative contributions differently.
 */
export interface Reason {
  /** Stable machine code, e.g. "SAFETY_HAZARD_TERM". Safe to switch on. */
  code: string;
  /** One sentence an administrator can read without training. */
  message: string;
  /** Signed contribution to the score, in the same unit as the score. */
  impact: number;
  /** Literal evidence pulled from the report, e.g. ["exposed wire"]. */
  evidence?: string[];
}

/* ----------------------------------------------------------------------------
 * Input shapes
 * ------------------------------------------------------------------------- */

/**
 * The minimum an AI call needs to know about an issue. Deliberately a subset of
 * the `issues` table so Member 1 can call the AI *before* the row exists (live
 * suggestions while the student is still typing) and Member 3 can call it
 * server-side straight after insert.
 */
export interface IssueInput {
  /** Present only when the issue already exists in the database. */
  id?: string;
  title: string;
  description: string;
  /** Free-text location, e.g. "AB1 Block, 2nd Floor, Near Main Library". */
  location: string;
  /** Student's own choice, if any. A weak prior - never blindly trusted. */
  category?: IssueCategory | null;
  /** ISO-8601. Defaults to "now". Drives the time-elapsed factor. */
  reportedAt?: string;
  /** True when an image was attached - a small trust signal for priority. */
  hasImage?: boolean;
  /** Number of other students who confirmed this report. */
  confirmations?: number;
  /** Who filed it. Only used for spam signals (repeat submissions, bursts). */
  reporterId?: string | null;
}

/**
 * An existing issue that a new report is compared against during duplicate
 * detection. Mirrors the columns Member 3 exposes from the `issues` table.
 */
export interface ExistingIssue {
  id: string;
  title: string;
  description: string;
  location: string;
  category: IssueCategory;
  status: IssueStatus;
  priority?: IssuePriority;
  reportedAt: string;
  /** Set when this row is itself already linked to a parent issue. */
  duplicateOf?: string | null;
  /** Needed for the repeat-submission and burst spam signals. */
  reporterId?: string | null;
}

/* ----------------------------------------------------------------------------
 * Categorization
 * ------------------------------------------------------------------------- */

export interface CategorySuggestion {
  category: IssueCategory;
  /** 0..1 calibrated confidence. Low values should nudge a human to check. */
  confidence: number;
  engine: SuggestionEngine;
  reasons: Reason[];
  /** Ranked runners-up, so the admin can switch with one click. */
  alternatives: Array<{ category: IssueCategory; confidence: number }>;
  /**
   * Set when the rule engine and the LLM disagreed. The UI should show both so
   * the admin knows the suggestion is contested rather than confident.
   */
  disagreement?: {
    rules: IssueCategory;
    llm: IssueCategory;
    resolvedBy: "rules" | "llm";
  };
}

/* ----------------------------------------------------------------------------
 * Priority
 * ------------------------------------------------------------------------- */

/** The five PS 9 priority factors, plus crowd corroboration. */
export type PriorityFactorKey =
  | "safetyRisk"
  | "peopleAffected"
  | "timeElapsed"
  | "recurrence"
  | "activityDisruption"
  | "corroboration";

export interface PriorityFactor {
  key: PriorityFactorKey;
  /** Human label for the dashboard, e.g. "Safety risk". */
  label: string;
  /** Normalised 0..1 strength of this factor for this issue. */
  value: number;
  /** Factor weight from config, 0..1. */
  weight: number;
  /** value * weight * 100 - what this factor added to the score. */
  contribution: number;
  /** Why this factor scored the way it did. */
  reasons: Reason[];
}

export interface PrioritySuggestion {
  priority: IssuePriority;
  /** 0..100 explainable score. Bands are defined in config. */
  score: number;
  confidence: number;
  engine: SuggestionEngine;
  /** One entry per factor, ordered by contribution descending. */
  factors: PriorityFactor[];
  /** Flattened top reasons, ready to render as bullet points. */
  reasons: Reason[];
  /**
   * True when the issue looks safety-critical. PS 9 requires these to be
   * flagged for prompt human review; the AI must never suppress them.
   */
  requiresHumanReview: boolean;
  /**
   * Set when the safety floor raised the priority above what the raw score
   * produced. Recorded so the decision stays auditable.
   */
  safetyFloorApplied?: { from: IssuePriority; to: IssuePriority };
}

/* ----------------------------------------------------------------------------
 * Department routing
 * ------------------------------------------------------------------------- */

export interface DepartmentSuggestion {
  department: Department;
  confidence: number;
  engine: SuggestionEngine;
  reasons: Reason[];
  alternatives: Array<{ department: Department; confidence: number }>;
}

/* ----------------------------------------------------------------------------
 * Duplicate detection
 * ------------------------------------------------------------------------- */

/** Per-signal breakdown so the admin can see *why* two reports look alike. */
export interface DuplicateSignals {
  titleSimilarity: number;
  descriptionSimilarity: number;
  assetOverlap: number;
  locationMatch: number;
  categoryMatch: number;
  timeProximity: number;
  /** Present only when embeddings were available. */
  semanticSimilarity?: number;
}

export type DuplicateVerdict =
  | "likely_duplicate"
  | "possible_duplicate"
  | "weak_match";

export interface DuplicateMatch {
  issueId: string;
  title: string;
  location: string;
  category: IssueCategory;
  status: IssueStatus;
  reportedAt: string;
  /** 0..1 fused similarity. */
  score: number;
  verdict: DuplicateVerdict;
  signals: DuplicateSignals;
  reasons: Reason[];
  /** Terms present in both reports - highlighted in the review UI. */
  sharedTerms: string[];
  /**
   * Always true. Encoded in the type as a reminder that PS 9 forbids silently
   * discarding reports: an administrator must confirm every link.
   */
  requiresConfirmation: true;
  /**
   * True when either report looks safety-critical. Such pairs must never be
   * auto-merged, even if an operator enables bulk actions later.
   */
  doNotAutoMerge: boolean;
}

export interface DuplicateReport {
  matches: DuplicateMatch[];
  /** Best match, or null when nothing cleared the weak-match floor. */
  best: DuplicateMatch | null;
  /** How many existing issues were compared, after candidate filtering. */
  comparedCount: number;
  engine: SuggestionEngine;
}

/* ----------------------------------------------------------------------------
 * Full analysis - the single call Member 1 and Member 3 use
 * ------------------------------------------------------------------------- */

/* ----------------------------------------------------------------------------
 * Headline scores, frequency and spam suspicion
 * ------------------------------------------------------------------------- */

/** One named 0..100 score with the reasons behind it. */
export interface NamedScore {
  score: number;
  reasons: Reason[];
}

/**
 * The four headline scores the admin dashboard shows next to the priority.
 *
 * They are *views* of the same evidence the priority model weighs, not a
 * second competing model: the weighted risk score stays `priority.score`, so
 * the calibrated priority bands are unchanged.
 */
export interface AnalysisScores {
  severity: NamedScore;
  safetyRisk: NamedScore;
  urgency: NamedScore;
  frequency: NamedScore;
}

/** How often complaints like this one have been filed (PS: frequency analysis). */
export interface FrequencyReport {
  /** Earlier complaints judged to be about the same kind of problem here. */
  similarCount: number;
  last7Days: number;
  last30Days: number;
  /** How many of those are still unresolved. */
  unresolvedCount: number;
  /** Ids of the related complaints, newest first, for a drill-down. */
  relatedIssueIds: string[];
  /** 0..100 saturating score. */
  score: number;
  reasons: Reason[];
}

export type SpamSuspicion = "none" | "low" | "elevated" | "high";

/**
 * Advisory spam/abuse assessment.
 *
 * It exists to route a submission to closer admin attention, never to reject
 * it: `autoReject` is typed as the literal `false`, and a report that looks
 * like a genuine safety hazard is capped at "low" so a spam flag can never
 * bury a real danger.
 */
export interface SpamAssessment {
  suspicion: SpamSuspicion;
  /** 0..1 */
  score: number;
  flags: Reason[];
  requiresAdminAttention: boolean;
  autoReject: false;
  /** Always present so the UI can show the caveat next to the flag. */
  note: string;
}

export interface IssueAnalysis {
  category: CategorySuggestion;
  priority: PrioritySuggestion;
  department: DepartmentSuggestion;
  duplicates: DuplicateReport;
  scores: AnalysisScores;
  frequency: FrequencyReport;
  spam: SpamAssessment;
  /** One-paragraph summary for the admin issue drawer. */
  summary: string;
  meta: AnalysisMeta;
}

export interface AnalysisMeta {
  /** Overall engine used, derived from the individual suggestions. */
  engine: SuggestionEngine;
  /** Wall-clock milliseconds spent in the analysis. */
  durationMs: number;
  /** True when the result came from the in-process cache. */
  cached: boolean;
  /** Non-fatal problems, e.g. "llm_timeout". Safe to show in a dev badge. */
  degradations: string[];
  /** Module version, so a stale deployment is visible in the payload. */
  version: string;
}

/* ----------------------------------------------------------------------------
 * Analytics / recurring-issue insights (PS 9 sections 5.G and 6.5)
 * ------------------------------------------------------------------------- */

export interface Hotspot {
  location: string;
  category: IssueCategory;
  count: number;
  unresolvedCount: number;
  /** Mean hours from report to resolution, over resolved issues only. */
  avgResolutionHours: number | null;
  /** Reports in the recent window vs the window before it. */
  trend: "rising" | "steady" | "falling";
  recentCount: number;
  previousCount: number;
  /** 0..100 composite of volume, recency and unresolved backlog. */
  recurrenceScore: number;
  reasons: Reason[];
}

export interface CategoryStat {
  category: IssueCategory;
  count: number;
  unresolvedCount: number;
  avgResolutionHours: number | null;
}

export interface DepartmentStat {
  department: Department;
  assigned: number;
  unresolved: number;
  avgResolutionHours: number | null;
}

/** An issue that has been open longer than its priority band allows. */
export interface AgingAlert {
  issueId: string;
  title: string;
  priority: IssuePriority;
  ageHours: number;
  slaHours: number;
}

export interface InsightsReport {
  totals: {
    total: number;
    open: number;
    inProgress: number;
    resolved: number;
    highPriority: number;
    awaitingAssignment: number;
    duplicatesLinked: number;
  };
  hotspots: Hotspot[];
  byCategory: CategoryStat[];
  byDepartment: DepartmentStat[];
  /** Overall mean resolution time in hours, or null when nothing is resolved. */
  avgResolutionHours: number | null;
  /** Plain-language findings for the dashboard header. */
  narrative: string[];
  agingAlerts: AgingAlert[];
}

/** Shape Member 2 passes to the insights engine (a row from `issues`). */
export interface InsightsIssueRow {
  id: string;
  title: string;
  category: IssueCategory;
  location: string;
  status: IssueStatus;
  priority: IssuePriority;
  department?: Department | null;
  reportedAt: string;
  resolvedAt?: string | null;
  duplicateOf?: string | null;
}
