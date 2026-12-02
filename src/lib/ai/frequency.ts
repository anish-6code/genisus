/**
 * Frequency analysis: how often has this kind of problem been reported here?
 *
 * A single broken tap is a repair job. The fifth broken tap in the same
 * washroom in two months is a maintenance decision (replace the fitting, not
 * the washer), and the admin should see that before assigning. This module
 * counts the earlier complaints that describe the same kind of problem at the
 * same place and turns the count into a 0..100 score with reasons.
 *
 * It differs from duplicate detection on purpose. Duplicates ask "is this the
 * same incident?" and only look at open, unlinked reports. Frequency asks "is
 * this a recurring pattern?" and therefore *includes* resolved reports and
 * reports already linked as duplicates: a problem that was fixed three times
 * and keeps coming back is exactly what it exists to surface.
 */

import { FREQUENCY } from "./config";
import type {
  ExistingIssue,
  FrequencyReport,
  IssueCategory,
  IssueInput,
  Reason,
} from "@/types/ai";
import { assetOverlap } from "@/lib/similarity/assets";
import { locationSimilarity } from "@/lib/similarity/location";
import { round, titleSimilarity } from "@/lib/similarity/metrics";

const DAY_MS = 86_400_000;

/** Saturating map from a count to 0..100, so the tenth report adds little. */
export function frequencyScore(count: number): number {
  if (count <= 0) return 0;
  return round((1 - Math.exp(-count / FREQUENCY.saturationCount)) * 100, 1);
}

/**
 * Is `candidate` the same kind of problem at the same place as `input`?
 * All three must hold: same place, same category, same fault.
 */
function isSimilar(
  input: IssueInput,
  category: IssueCategory,
  candidate: ExistingIssue,
): boolean {
  if (candidate.category !== category) return false;
  if (locationSimilarity(input.location, candidate.location) < FREQUENCY.locationThreshold) {
    return false;
  }
  const inputBody = `${input.title} ${input.description}`;
  const candidateBody = `${candidate.title} ${candidate.description}`;
  // `assetOverlap` returns exactly 0.5 when either side names no recognisable
  // item, so a strict ">" means "both named an item and they coincide".
  const sameItem = assetOverlap(inputBody, candidateBody) > FREQUENCY.assetThreshold;
  const similarTitle = titleSimilarity(input.title, candidate.title) >= 0.4;
  return sameItem || similarTitle;
}

export function assessFrequency(
  input: IssueInput,
  category: IssueCategory,
  existing: ExistingIssue[],
  now: Date = new Date(),
): FrequencyReport {
  const cutoff = now.getTime() - FREQUENCY.lookbackDays * DAY_MS;

  const related = existing
    .filter((issue) => {
      if (input.id && issue.id === input.id) return false;
      const t = new Date(issue.reportedAt).getTime();
      if (Number.isFinite(t) && t < cutoff) return false;
      return isSimilar(input, category, issue);
    })
    .sort(
      (a, b) =>
        new Date(b.reportedAt).getTime() - new Date(a.reportedAt).getTime(),
    );

  const within = (days: number) =>
    related.filter((issue) => {
      const t = new Date(issue.reportedAt).getTime();
      return Number.isFinite(t) && now.getTime() - t <= days * DAY_MS;
    }).length;

  const similarCount = related.length;
  const last7Days = within(7);
  const last30Days = within(30);
  const unresolvedCount = related.filter((i) => i.status !== "Resolved").length;
  const resolvedCount = similarCount - unresolvedCount;

  // A recent cluster is stronger evidence of a live pattern than the same
  // number of reports spread over two months.
  const recencyBoost = last7Days >= 2 ? 1.25 : 1;
  const score = Math.min(100, round(frequencyScore(similarCount) * recencyBoost, 1));

  const reasons: Reason[] = [];
  if (similarCount === 0) {
    reasons.push({
      code: "FIRST_REPORT",
      message: "No earlier complaint about this problem at this location.",
      impact: 0,
    });
  } else {
    reasons.push({
      code: "SIMILAR_COMPLAINTS",
      message: `${similarCount} earlier complaint${similarCount === 1 ? "" : "s"} about the same problem at this location in the last ${FREQUENCY.lookbackDays} days.`,
      impact: score,
    });
    if (last7Days >= 2) {
      reasons.push({
        code: "RECENT_CLUSTER",
        message: `${last7Days} of them were filed in the last 7 days, so the problem is active now.`,
        impact: round(score * 0.25, 1),
      });
    }
    if (resolvedCount > 0) {
      reasons.push({
        code: "FIXED_BEFORE",
        message: `${resolvedCount} ${resolvedCount === 1 ? "was" : "were"} marked resolved before, yet the problem came back - the earlier fix may not have addressed the cause.`,
        impact: round(Math.min(resolvedCount, 3) * 5, 1),
      });
    }
    if (unresolvedCount > 0) {
      reasons.push({
        code: "STILL_OPEN",
        message: `${unresolvedCount} ${unresolvedCount === 1 ? "is" : "are"} still unresolved.`,
        impact: round(Math.min(unresolvedCount, 3) * 3, 1),
      });
    }
  }

  return {
    similarCount,
    last7Days,
    last30Days,
    unresolvedCount,
    relatedIssueIds: related.map((i) => i.id).slice(0, 10),
    score,
    reasons,
  };
}
