/**
 * Duplicate-threshold calibration.
 *
 * Prints the fused score and every signal for each labelled pair, then reports
 * the widest gap between the lowest true duplicate and the highest non-
 * duplicate. The `likelyThreshold` in config.ts should sit inside that gap.
 *
 *     npx tsx scripts/calibrate-duplicates.ts
 */

import { findDuplicates } from "@/lib/ai/duplicates";
import { DUPLICATES } from "@/lib/ai/config";
import { DUPLICATE_PAIRS } from "../tests/fixtures/golden-issues";

const NOW = new Date("2026-10-10T12:00:00.000Z");
const RECENT = "2026-10-10T09:00:00.000Z";

const rows = DUPLICATE_PAIRS.map((pair) => {
  const report = findDuplicates(
    { ...pair.incoming, reportedAt: NOW.toISOString() },
    [{ id: "candidate", ...pair.existing, status: "Reported", reportedAt: RECENT }],
    { now: NOW },
  );
  const best = report.best;
  return {
    id: pair.id,
    expect: pair.expectDuplicate,
    score: best?.score ?? 0,
    verdict: best?.verdict ?? "none",
    desc: best?.signals.descriptionSimilarity ?? 0,
    title: best?.signals.titleSimilarity ?? 0,
    asset: best?.signals.assetOverlap ?? 0,
    loc: best?.signals.locationMatch ?? 0,
    note: pair.note ?? "",
  };
});

console.log("\nid   expect  score  verdict             desc  title  asset  loc");
for (const r of [...rows].sort((a, b) => b.score - a.score)) {
  console.log(
    `${r.id}  ${(r.expect ? "DUP" : "no ").padEnd(6)} ${r.score.toFixed(3)}  ` +
      `${r.verdict.padEnd(18)} ${r.desc.toFixed(2)}  ${r.title.toFixed(2)}   ` +
      `${r.asset.toFixed(2)}   ${r.loc.toFixed(2)}`,
  );
}

const dupScores = rows.filter((r) => r.expect).map((r) => r.score);
const nonScores = rows.filter((r) => !r.expect).map((r) => r.score);
const lowestDup = Math.min(...dupScores);
const highestNon = Math.max(...nonScores);

console.log(
  `\nlowest true duplicate   = ${lowestDup.toFixed(3)}` +
    `\nhighest non-duplicate   = ${highestNon.toFixed(3)}` +
    `\nseparating gap          = ${(lowestDup - highestNon).toFixed(3)}` +
    `\nmidpoint of that gap    = ${((lowestDup + highestNon) / 2).toFixed(3)}` +
    `\ncurrent likelyThreshold = ${DUPLICATES.likelyThreshold}`,
);

if (lowestDup <= highestNon) {
  console.log(
    "\nThe classes overlap: no single threshold separates them. Strengthen a signal rather than moving the threshold.\n",
  );
} else {
  const ok =
    DUPLICATES.likelyThreshold > highestNon && DUPLICATES.likelyThreshold <= lowestDup;
  console.log(
    ok
      ? "\nThreshold sits inside the separating gap.\n"
      : "\nThreshold is OUTSIDE the separating gap - move it to the midpoint above.\n",
  );
}
