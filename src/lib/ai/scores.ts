/**
 * The four headline scores: severity, safety risk, urgency and frequency.
 *
 * The admin dashboard wants these as separate, named numbers so a reviewer can
 * read "safety 68, urgency 20, frequency 33" at a glance. They are derived
 * from the same evidence the priority model already weighs rather than from a
 * second model, for two reasons:
 *
 *   1. One source of truth. Two models answering "how risky is this?" will
 *      eventually disagree, and then the admin has to guess which to believe.
 *   2. The priority bands were calibrated against the labelled set. Replacing
 *      the weighted score with a new blend would silently invalidate that
 *      calibration, so the weighted risk score stays `priority.score` and these
 *      four are an explanation of it, not a competitor to it.
 */

import type {
  AnalysisScores,
  FrequencyReport,
  NamedScore,
  PriorityFactor,
  PriorityFactorKey,
  PrioritySuggestion,
  Reason,
} from "@/types/ai";
import { round } from "@/lib/similarity/metrics";

function factor(priority: PrioritySuggestion, key: PriorityFactorKey): PriorityFactor {
  const found = priority.factors.find((f) => f.key === key);
  if (!found) throw new Error(`priority result is missing factor "${key}"`);
  return found;
}

function topReasons(factors: PriorityFactor[], limit = 3): Reason[] {
  return factors
    .flatMap((f) => f.reasons)
    .sort((a, b) => Math.abs(b.impact) - Math.abs(a.impact))
    .slice(0, limit);
}

/** Never leave a score without an explanation; "nothing found" is an answer. */
function withFallback(reasons: Reason[], code: string, message: string): Reason[] {
  return reasons.length > 0 ? reasons : [{ code, message, impact: 0 }];
}

const pct = (value: number) => round(Math.max(0, Math.min(1, value)) * 100, 1);

/**
 * Derive the four named scores.
 *
 *  - safetyRisk: the safety factor alone.
 *  - urgency:    how soon it needs attention - disruption to a scheduled
 *                activity (60%) and how long it has been going on (40%).
 *  - severity:   how bad the fault is if left alone - the safety hazard (60%)
 *                and how many people it reaches (40%).
 *  - frequency:  taken straight from the frequency analysis.
 */
export function deriveScores(
  priority: PrioritySuggestion,
  frequency: FrequencyReport,
): AnalysisScores {
  const safety = factor(priority, "safetyRisk");
  const reach = factor(priority, "peopleAffected");
  const disruption = factor(priority, "activityDisruption");
  const elapsed = factor(priority, "timeElapsed");

  const safetyRisk: NamedScore = {
    score: pct(safety.value),
    reasons:
      safety.reasons.length > 0
        ? safety.reasons
        : [
            {
              code: "NO_HAZARD_DETECTED",
              message: "No hazard wording was found in the report.",
              impact: 0,
            },
          ],
  };

  const urgency: NamedScore = {
    score: pct(0.6 * disruption.value + 0.4 * elapsed.value),
    reasons: withFallback(
      topReasons([disruption, elapsed], 3),
      "NO_URGENCY_SIGNAL",
      "No scheduled activity or long-running fault was mentioned.",
    ),
  };

  const severity: NamedScore = {
    score: pct(0.6 * safety.value + 0.4 * reach.value),
    reasons: withFallback(
      topReasons([safety, reach], 3),
      "LIMITED_IMPACT",
      "No hazard wording was found and the report describes a limited area.",
    ),
  };

  return {
    severity,
    safetyRisk,
    urgency,
    frequency: { score: frequency.score, reasons: frequency.reasons },
  };
}
