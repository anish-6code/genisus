/**
 * Responsible-department routing (PS 9 section 6.3).
 *
 * The category tells you what kind of problem it is; the department tells you
 * who fixes it, and the two are not the same mapping. A projector filed under
 * "Electrical" is still an equipment job. A computer that will not reach the
 * network is a networking job, not an equipment job. Getting this right is
 * what turns a classification into a work order.
 *
 * Strategy: start from the category default, then let specific asset keywords
 * override it, and explain which keyword caused the override.
 */

import { CATEGORY_TO_DEPARTMENT, DEPARTMENT_OVERRIDES } from "./taxonomy";
import type {
  Department,
  DepartmentSuggestion,
  IssueCategory,
  IssueInput,
  Reason,
  SuggestionEngine,
} from "@/types/ai";
import { clamp01, round } from "@/lib/similarity/metrics";
import { normalizeForClassification } from "@/lib/similarity/normalize";

export interface DepartmentOptions {
  engine?: SuggestionEngine;
  /** Optional model opinion, accepted only if it is a known department. */
  llmDepartment?: Department | null;
}

/**
 * Suggest the department that should own this issue.
 *
 * Override scoring counts *how many* matching keywords each override group
 * contributed, so a report naming three networking terms beats one that
 * happens to mention a single socket.
 */
export function suggestDepartment(
  input: IssueInput,
  category: IssueCategory,
  options: DepartmentOptions = {},
): DepartmentSuggestion {
  const text = normalizeForClassification(
    `${input.title} ${input.description} ${input.location ?? ""}`,
  );

  const base = CATEGORY_TO_DEPARTMENT[category];
  const reasons: Reason[] = [
    {
      code: "CATEGORY_DEFAULT",
      message: `${category} issues are handled by ${base} by default.`,
      impact: 1,
    },
  ];

  // Tally keyword evidence per department.
  const tally = new Map<Department, { hits: string[]; note: string }>();
  for (const override of DEPARTMENT_OVERRIDES) {
    const hits = override.terms.filter((term) =>
      new RegExp(`\\b${term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(text),
    );
    if (hits.length === 0) continue;
    const existing = tally.get(override.department);
    if (existing) {
      existing.hits.push(...hits);
    } else {
      tally.set(override.department, { hits: [...hits], note: override.note });
    }
  }

  // The category default gets a free point so it wins ties.
  const scores = new Map<Department, number>();
  scores.set(base, 1);
  for (const [department, { hits }] of tally) {
    scores.set(department, (scores.get(department) ?? 0) + hits.length * 1.2);
  }

  const ranked = [...scores.entries()].sort((a, b) => b[1] - a[1]);
  const topEntry = ranked[0];
  let department: Department = topEntry ? topEntry[0] : base;
  let topScore = topEntry ? topEntry[1] : 1;

  if (department !== base) {
    const evidence = tally.get(department);
    reasons.push({
      code: "KEYWORD_OVERRIDE",
      message: `Routed to ${department} instead: ${evidence?.note ?? "specific keywords matched"} (${evidence?.hits
        .slice(0, 3)
        .map((h) => `"${h}"`)
        .join(", ")}).`,
      impact: 2,
      evidence: evidence?.hits.slice(0, 4),
    });
  }

  // A model opinion is accepted only when keyword evidence is thin.
  if (options.llmDepartment && options.llmDepartment !== department) {
    if (topScore <= 1.2) {
      reasons.push({
        code: "LLM_ROUTING",
        message: `Keyword evidence was weak; the language model suggested ${options.llmDepartment}.`,
        impact: 1,
      });
      department = options.llmDepartment;
      topScore = 1.5;
    } else {
      reasons.push({
        code: "LLM_ROUTING_REJECTED",
        message: `The language model suggested ${options.llmDepartment}, but keyword evidence for ${department} was stronger.`,
        impact: -0.5,
      });
    }
  }

  const runnerUps = ranked
    .filter(([dept]) => dept !== department)
    .slice(0, 2)
    .map(([dept, score]) => ({
      department: dept,
      confidence: round(clamp01(score / (topScore + score)), 3),
    }));

  return {
    department,
    confidence: round(confidenceFromScore(topScore, ranked), 3),
    engine: options.engine ?? "rules",
    reasons,
    alternatives: runnerUps,
  };
}

/**
 * Confidence from how decisively the winner beat the field. A lone default
 * with no keyword support is only moderately confident, which is honest: we
 * inferred the department from the category alone.
 */
function confidenceFromScore(
  topScore: number,
  ranked: Array<[Department, number]>,
): number {
  const second = ranked[1]?.[1] ?? 0;
  if (topScore <= 1) return 0.55;
  const margin = topScore - second;
  return clamp01(0.55 + 0.12 * Math.min(topScore, 3) + 0.1 * Math.min(margin, 2));
}
