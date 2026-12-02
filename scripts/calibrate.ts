/**
 * Band calibration helper.
 *
 * Prints the raw priority score for every golden issue next to its expected
 * minimum band, so the cut-offs in `PRIORITY_BANDS` can be set from the actual
 * score distribution instead of guessed. Re-run this after changing any factor
 * weight or detector:
 *
 *     npx tsx scripts/calibrate.ts
 *
 * It also reports, for each candidate cut-off, how many golden cases would be
 * satisfied - which is the number that should drive the decision.
 */

import { recommendPriority } from "@/lib/ai/priority";
import { GOLDEN_ISSUES } from "../tests/fixtures/golden-issues";
import type { IssuePriority } from "@/types/ai";

const NOW = new Date("2026-10-10T12:00:00.000Z");

const rows = GOLDEN_ISSUES.map((golden) => {
  const result = recommendPriority(
    { ...golden, reportedAt: NOW.toISOString() },
    { now: NOW },
  );
  return {
    id: golden.id,
    title: golden.title.slice(0, 44),
    expected: golden.expectedPriorityAtLeast,
    score: result.score,
    got: result.priority,
    safety: result.factors.find((f) => f.key === "safetyRisk")?.value ?? 0,
    flagged: result.requiresHumanReview,
    expectFlag: Boolean(golden.expectSafetyFlag),
  };
});

console.log("\nScore distribution by expected minimum band\n");
const bands: IssuePriority[] = ["Low", "Medium", "High", "Critical"];
for (const band of bands) {
  const group = rows.filter((r) => r.expected === band);
  if (group.length === 0) continue;
  const scores = group.map((r) => r.score).sort((a, b) => a - b);
  console.log(
    `expected >= ${band.padEnd(8)} n=${String(group.length).padStart(2)}  ` +
      `min=${scores[0]!.toFixed(1).padStart(5)}  ` +
      `median=${scores[Math.floor(scores.length / 2)]!.toFixed(1).padStart(5)}  ` +
      `max=${scores[scores.length - 1]!.toFixed(1).padStart(5)}`,
  );
}

console.log("\nPer-issue detail (sorted by score)\n");
console.log(
  "id   score  safety  expected>=  got        flag  title",
);
for (const r of [...rows].sort((a, b) => a.score - b.score)) {
  const flagMark = r.expectFlag ? (r.flagged ? " ok " : "MISS") : r.flagged ? "over" : "  - ";
  console.log(
    `${r.id}  ${r.score.toFixed(1).padStart(5)}  ${r.safety.toFixed(2).padStart(5)}   ` +
      `${r.expected.padEnd(10)}  ${r.got.padEnd(9)}  ${flagMark}  ${r.title}`,
  );
}

// What cut-offs would satisfy the labels?
console.log("\nCut-off search\n");
for (const target of ["Medium", "High", "Critical"] as IssuePriority[]) {
  const needAtLeast = rows.filter(
    (r) => bands.indexOf(r.expected) >= bands.indexOf(target),
  );
  const mustStayBelow = rows.filter(
    (r) => bands.indexOf(r.expected) < bands.indexOf(target),
  );
  const minNeeded = Math.min(...needAtLeast.map((r) => r.score));
  const maxBelow = Math.max(...mustStayBelow.map((r) => r.score), 0);
  console.log(
    `${target.padEnd(9)} lowest case needing it = ${minNeeded.toFixed(1).padStart(5)}` +
      `   highest case allowed below = ${maxBelow.toFixed(1).padStart(5)}` +
      `   ${minNeeded > maxBelow ? "separable" : "OVERLAP - labels conflict or detectors too weak"}`,
  );
}

const missedFlags = rows.filter((r) => r.expectFlag && !r.flagged);
const overFlags = rows.filter((r) => !r.expectFlag && r.flagged);
console.log(
  `\nsafety flags: ${rows.filter((r) => r.expectFlag).length} expected, ` +
    `${missedFlags.length} missed (${missedFlags.map((r) => r.id).join(",") || "none"}), ` +
    `${overFlags.length} extra (${overFlags.map((r) => r.id).join(",") || "none"})\n`,
);
