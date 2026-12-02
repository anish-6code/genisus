/**
 * Performance guard rails.
 *
 * The whole architecture rests on the rule engines being fast enough to be the
 * default path rather than a fallback of last resort. That was not true at
 * first: the evaluation harness measured 171 ms per analysis because the
 * normaliser rebuilt around three hundred regular expressions on every call.
 * Precompiling the substitution tables and memoising the two pipeline entry
 * points brought it to roughly 7 ms.
 *
 * These budgets are deliberately loose - several times the measured figure -
 * so they do not fail on a loaded CI runner, but they will catch a regression
 * of that magnitude, which is what they are for.
 */

import { describe, expect, it } from "vitest";
import { analyzeIssueSync } from "@/lib/ai/analyze";
import { categorizeWithRules } from "@/lib/ai/categorize";
import { findDuplicates } from "@/lib/ai/duplicates";
import { recommendPriority } from "@/lib/ai/priority";
import { descriptionSimilarity } from "@/lib/similarity/metrics";
import { normalizeForSimilarity } from "@/lib/similarity/normalize";
import { GOLDEN_ISSUES } from "./fixtures/golden-issues";
import type { ExistingIssue } from "@/types/ai";

const NOW = new Date("2026-10-10T12:00:00.000Z");

const candidates: ExistingIssue[] = GOLDEN_ISSUES.slice(0, 25).map((g, i) => ({
  id: `perf-${i}`,
  title: g.title,
  description: g.description,
  location: g.location,
  category: g.expectedCategory,
  status: "Reported",
  reportedAt: "2026-10-10T09:00:00.000Z",
}));

/** Average milliseconds per call over `iterations` runs. */
function perCall(iterations: number, fn: (i: number) => void): number {
  // One warm-up pass, so JIT compilation is not charged to the measurement.
  fn(0);
  const start = performance.now();
  for (let i = 0; i < iterations; i++) fn(i);
  return (performance.now() - start) / iterations;
}

describe("normalisation cost", () => {
  it("normalises a report in well under a millisecond", () => {
    const text =
      "the water cooler outside the main library entrance is leaking continuously and water is spreading on the floor";
    const ms = perCall(2000, (i) => {
      // Vary the input so the memo cannot answer every call.
      normalizeForSimilarity(`${text} ${i % 50}`);
    });
    expect(ms).toBeLessThan(0.5);
  });

  it("compares two descriptions in well under a millisecond", () => {
    const a = "the water cooler near the library is leaking and the floor is wet";
    const b = "water leaking from the drinking water unit at the library entrance";
    const ms = perCall(2000, (i) => {
      descriptionSimilarity(`${a} ${i % 50}`, b);
    });
    expect(ms).toBeLessThan(1);
  });
});

describe("engine cost", () => {
  it("categorises in under a millisecond", () => {
    const ms = perCall(500, (i) => {
      categorizeWithRules(GOLDEN_ISSUES[i % GOLDEN_ISSUES.length]!);
    });
    expect(ms).toBeLessThan(1);
  });

  it("scores priority in under a millisecond", () => {
    const ms = perCall(500, (i) => {
      recommendPriority(
        { ...GOLDEN_ISSUES[i % GOLDEN_ISSUES.length]!, reportedAt: NOW.toISOString() },
        { now: NOW },
      );
    });
    expect(ms).toBeLessThan(1);
  });

  it("searches 25 candidates for duplicates in a few milliseconds", () => {
    const ms = perCall(200, (i) => {
      findDuplicates(
        { ...GOLDEN_ISSUES[i % GOLDEN_ISSUES.length]!, reportedAt: NOW.toISOString() },
        candidates,
        { now: NOW },
      );
    });
    expect(ms).toBeLessThan(25);
  });
});

describe("full analysis cost", () => {
  it("completes an offline analysis against 25 candidates well inside a request budget", () => {
    const ms = perCall(100, (i) => {
      analyzeIssueSync(
        { ...GOLDEN_ISSUES[i % GOLDEN_ISSUES.length]!, reportedAt: NOW.toISOString() },
        { existingIssues: candidates, now: NOW },
      );
    });
    // Measured at roughly 7 ms; 40 ms leaves ample room for a slow runner
    // while still catching the kind of regression that prompted this test.
    expect(ms).toBeLessThan(40);
  });

  it("scales linearly rather than quadratically in the candidate count", () => {
    const small = candidates.slice(0, 5);
    const large = candidates.slice(0, 25);
    const issue = { ...GOLDEN_ISSUES[0]!, reportedAt: NOW.toISOString() };

    const smallMs = perCall(200, () => {
      findDuplicates(issue, small, { now: NOW });
    });
    const largeMs = perCall(200, () => {
      findDuplicates(issue, large, { now: NOW });
    });

    // 5x the candidates should cost well under 15x the time. A quadratic
    // blow-up in the TF-IDF index or the pairwise loop would breach this.
    expect(largeMs).toBeLessThan(Math.max(smallMs, 0.05) * 15);
  });
});
