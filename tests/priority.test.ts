/**
 * Priority engine tests.
 *
 * The safety-guard tests are the important ones. PS 9 says safety-critical
 * issues must be flagged for prompt human review and must not be suppressed by
 * AI, so those are invariants, not preferences - they get explicit tests that
 * would fail loudly if someone later "optimised" the weights.
 */

import { describe, expect, it } from "vitest";
import {
  assessCorroboration,
  assessDisruption,
  assessPeopleAffected,
  assessRecurrence,
  assessSafety,
  assessTimeElapsed,
  priorityAtLeast,
  recommendPriority,
  scoreToPriority,
} from "@/lib/ai/priority";
import { PRIORITY, PRIORITY_BANDS, PRIORITY_WEIGHTS } from "@/lib/ai/config";
import { GOLDEN_ISSUES } from "./fixtures/golden-issues";
import type { ExistingIssue, IssueInput } from "@/types/ai";

const NOW = new Date("2026-10-10T12:00:00.000Z");

const issue = (over: Partial<IssueInput> = {}): IssueInput => ({
  title: "Tube light not working",
  description: "the tube light in the classroom is not working",
  location: "AB1 Block, Room 204",
  reportedAt: NOW.toISOString(),
  ...over,
});

describe("factor weights", () => {
  it("sum to 1.0 so the score lands in 0..100 without renormalisation", () => {
    const total = Object.values(PRIORITY_WEIGHTS).reduce((a, b) => a + b, 0);
    expect(total).toBeCloseTo(1, 5);
  });
});

describe("safety assessment", () => {
  it("detects an explicit hazard term", () => {
    const { value, reasons } = assessSafety(
      "there is an exposed wire hanging near the socket",
    );
    expect(value).toBeGreaterThanOrEqual(0.9);
    expect(reasons[0]?.code).toBe("SAFETY_HAZARD_TERM");
  });

  it("takes the maximum severity rather than summing mild terms", () => {
    const mild = assessSafety("it is dark and the floor is slippery and there is sewage");
    const severe = assessSafety("there is a live wire");
    expect(severe.value).toBeGreaterThan(mild.value);
  });

  it("fires on a dangerous combination neither word expresses alone", () => {
    const combo = assessSafety(
      "water from the leaking pipe has reached the power socket",
    );
    expect(combo.value).toBeGreaterThanOrEqual(0.9);
    expect(combo.reasons.some((r) => r.code === "SAFETY_COMBINATION")).toBe(true);
  });

  it("stays at zero for an ordinary complaint", () => {
    expect(assessSafety("the printer is not printing").value).toBe(0);
  });

  it("does not match a hazard word inside another word", () => {
    // "sparking" must not be found in "sparkling".
    expect(assessSafety("the sparkling water tap is broken").value).toBeLessThan(0.8);
  });
});

describe("people affected", () => {
  it("scores a high-footfall location above a private one", () => {
    const library = assessPeopleAffected("fan not working", "main library");
    const cabin = assessPeopleAffected("fan not working", "staff cabin");
    expect(library.value).toBeGreaterThan(cabin.value);
  });

  it("uses scope phrases from the description", () => {
    const wide = assessPeopleAffected(
      "no water in the entire hostel since morning",
      "boys hostel",
    );
    expect(wide.value).toBeGreaterThanOrEqual(0.9);
    expect(wide.reasons.some((r) => r.code === "WIDE_SCOPE")).toBe(true);
  });

  it("narrows the estimate when the reporter says it is just their room", () => {
    const narrow = assessPeopleAffected("the lock in my room is broken", "hostel");
    expect(narrow.value).toBeLessThanOrEqual(0.35);
  });

  it("assumes a moderate footprint rather than zero for an unknown location", () => {
    const unknown = assessPeopleAffected("something is broken", "zzz unknown place");
    expect(unknown.value).toBeGreaterThan(0);
  });
});

describe("activity disruption", () => {
  it("scores an exam disruption at the top of the range", () => {
    const { value } = assessDisruption(
      "our lab exam is going on and the projector failed",
    );
    expect(value).toBeGreaterThanOrEqual(0.9);
  });

  it("scores nothing when no activity is mentioned", () => {
    expect(assessDisruption("the tap is dripping slowly").value).toBe(0);
  });
});

describe("time elapsed", () => {
  it("is zero for a brand-new report", () => {
    expect(assessTimeElapsed(NOW.toISOString(), NOW).value).toBe(0);
  });

  it("grows with age and saturates at the configured ceiling", () => {
    const oneDay = assessTimeElapsed("2026-10-09T12:00:00.000Z", NOW).value;
    const oneWeek = assessTimeElapsed("2026-10-03T12:00:00.000Z", NOW).value;
    expect(oneWeek).toBeGreaterThan(oneDay);
    expect(oneWeek).toBeLessThanOrEqual(1);
  });

  it("handles a missing or unparseable timestamp without throwing", () => {
    expect(assessTimeElapsed(undefined, NOW).value).toBe(0);
    expect(assessTimeElapsed("not-a-date", NOW).value).toBe(0);
  });
});

describe("recurrence", () => {
  it("picks up the reporter saying it happened before", () => {
    const { value, reasons } = assessRecurrence(
      "this is the third time this month",
      issue(),
      [],
    );
    expect(value).toBeGreaterThan(0);
    expect(reasons[0]?.code).toBe("REPORTER_SAYS_RECURRING");
  });

  it("uses database history at the same location", () => {
    const history: ExistingIssue[] = [
      {
        id: "h1",
        title: "Tube light not working",
        description: "light out in room 204",
        location: "AB1 Block, Room 204",
        category: "Electrical",
        status: "Resolved",
        reportedAt: "2026-09-20T10:00:00.000Z",
      },
      {
        id: "h2",
        title: "Tube light flickering",
        description: "light flickering in room 204",
        location: "AB1 Block Room 204",
        category: "Electrical",
        status: "Resolved",
        reportedAt: "2026-09-28T10:00:00.000Z",
      },
    ];
    const { value, reasons } = assessRecurrence(
      "light not working",
      issue({ category: "Electrical" }),
      history,
    );
    expect(value).toBeGreaterThan(0.5);
    expect(reasons.some((r) => r.code === "HISTORY_AT_LOCATION")).toBe(true);
  });
});

describe("corroboration", () => {
  it("rises with the number of confirmations", () => {
    expect(assessCorroboration(issue({ confirmations: 3 })).value).toBeGreaterThan(
      assessCorroboration(issue({ confirmations: 1 })).value,
    );
  });

  it("gives a small lift for an attached photo", () => {
    expect(assessCorroboration(issue({ hasImage: true })).value).toBeGreaterThan(
      assessCorroboration(issue({ hasImage: false })).value,
    );
  });
});

describe("band mapping", () => {
  // Derived from PRIORITY_BANDS rather than hardcoded, so recalibrating the
  // cut-offs cannot leave a stale expectation behind.
  it("returns each band at its own lower bound", () => {
    for (const band of PRIORITY_BANDS) {
      expect(scoreToPriority(band.min)).toBe(band.priority);
    }
  });

  it("returns the next band down just below each bound", () => {
    for (let i = 0; i < PRIORITY_BANDS.length - 1; i++) {
      const band = PRIORITY_BANDS[i]!;
      const below = PRIORITY_BANDS[i + 1]!;
      expect(scoreToPriority(band.min - 0.01)).toBe(below.priority);
    }
  });

  it("clamps the extremes", () => {
    expect(scoreToPriority(100)).toBe("Critical");
    expect(scoreToPriority(0)).toBe("Low");
  });

  it("keeps the bands ordered and non-overlapping", () => {
    for (let i = 1; i < PRIORITY_BANDS.length; i++) {
      expect(PRIORITY_BANDS[i - 1]!.min).toBeGreaterThan(PRIORITY_BANDS[i]!.min);
    }
  });

  it("orders priorities correctly", () => {
    expect(priorityAtLeast("Critical", "High")).toBe(true);
    expect(priorityAtLeast("High", "High")).toBe(true);
    expect(priorityAtLeast("Medium", "High")).toBe(false);
  });
});

describe("recommendPriority", () => {
  it("returns a score, a band and a full factor breakdown", () => {
    const result = recommendPriority(issue(), { now: NOW });
    expect(result.score).toBeGreaterThanOrEqual(0);
    expect(result.score).toBeLessThanOrEqual(100);
    expect(result.factors).toHaveLength(6);
    expect(result.factors.every((f) => f.label.length > 0)).toBe(true);
  });

  it("explains the score as the sum of its factor contributions", () => {
    const result = recommendPriority(
      issue({
        title: "Exposed wire in library",
        description: "exposed wire near the reading area, many students sit there",
        location: "Main Library",
      }),
      { now: NOW },
    );
    const sum = result.factors.reduce((acc, f) => acc + f.contribution, 0);
    // The score is the factor sum (no LLM hint in this call).
    expect(Math.abs(sum - result.score)).toBeLessThan(0.1);
  });

  it("orders factors by contribution so the UI shows the biggest driver first", () => {
    const result = recommendPriority(
      issue({
        title: "Live wire in corridor",
        description: "live wire hanging in the corridor of the main library",
        location: "Main Library",
      }),
      { now: NOW },
    );
    for (let i = 1; i < result.factors.length; i++) {
      expect(result.factors[i - 1]!.contribution).toBeGreaterThanOrEqual(
        result.factors[i]!.contribution,
      );
    }
  });

  it("is deterministic for the same input and clock", () => {
    const a = recommendPriority(issue(), { now: NOW });
    const b = recommendPriority(issue(), { now: NOW });
    expect(a.score).toBe(b.score);
    expect(a.priority).toBe(b.priority);
  });
});

describe("safety guards required by PS 9", () => {
  it("flags a safety-critical report for human review", () => {
    const result = recommendPriority(
      issue({
        title: "Exposed wire",
        description: "an exposed wire is hanging in the corridor",
      }),
      { now: NOW },
    );
    expect(result.requiresHumanReview).toBe(true);
    expect(result.reasons.some((r) => r.code === "HUMAN_REVIEW_REQUIRED")).toBe(true);
  });

  it("never files a safety-critical report below the safety floor", () => {
    // A hazard in a deliberately low-impact setting: every other factor is near
    // zero, so only the floor can keep this out of Low/Medium.
    const result = recommendPriority(
      issue({
        title: "Broken glass in my cabin",
        description: "there is broken glass on the floor of my cabin",
        location: "staff cabin",
      }),
      { now: NOW },
    );
    expect(result.requiresHumanReview).toBe(true);
    expect(priorityAtLeast(result.priority, PRIORITY.safetyFloor)).toBe(true);
    expect(result.safetyFloorApplied).toBeDefined();
  });

  it("escalates an unmistakable hazard straight to Critical", () => {
    const result = recommendPriority(
      issue({
        title: "Gas leak near canteen kitchen",
        description: "strong smell of gas, the cylinder may be leaking",
        location: "Main Canteen Kitchen",
      }),
      { now: NOW },
    );
    expect(result.priority).toBe("Critical");
  });

  it("lets the model raise urgency", () => {
    const base = recommendPriority(issue(), { now: NOW });
    const lifted = recommendPriority(issue(), {
      now: NOW,
      llmUrgencyHint: { urgency: 0.95, rationale: "model saw a wider impact" },
    });
    expect(lifted.score).toBeGreaterThan(base.score);
    expect(lifted.reasons.some((r) => r.code === "LLM_URGENCY_LIFT")).toBe(true);
  });

  it("does not let the model lower urgency", () => {
    const base = recommendPriority(
      issue({
        title: "Exposed wire in library corridor",
        description: "exposed live wire where students walk, entire floor affected",
        location: "Main Library",
      }),
      { now: NOW },
    );
    const suppressed = recommendPriority(
      issue({
        title: "Exposed wire in library corridor",
        description: "exposed live wire where students walk, entire floor affected",
        location: "Main Library",
      }),
      { now: NOW, llmUrgencyHint: { urgency: 0.01, rationale: "not important" } },
    );
    expect(suppressed.score).toBe(base.score);
    expect(suppressed.priority).toBe(base.priority);
    expect(suppressed.requiresHumanReview).toBe(true);
  });

  it("caps how much the model can raise the score in one step", () => {
    const base = recommendPriority(issue(), { now: NOW });
    const lifted = recommendPriority(issue(), {
      now: NOW,
      llmUrgencyHint: { urgency: 1 },
    });
    expect(lifted.score - base.score).toBeLessThanOrEqual(8.01);
  });
});

describe("golden set: priority floors", () => {
  it.each(GOLDEN_ISSUES.map((g) => [g.id, g] as const))(
    "%s meets its expected minimum priority",
    (_id, golden) => {
      const result = recommendPriority(
        { ...golden, reportedAt: NOW.toISOString() },
        { now: NOW },
      );
      expect(
        priorityAtLeast(result.priority, golden.expectedPriorityAtLeast),
        `${golden.id} "${golden.title}": got ${result.priority} (score ${result.score}), expected at least ${golden.expectedPriorityAtLeast}`,
      ).toBe(true);
    },
  );

  it.each(
    GOLDEN_ISSUES.filter((g) => g.expectSafetyFlag).map((g) => [g.id, g] as const),
  )("%s is flagged for human safety review", (_id, golden) => {
    const result = recommendPriority(
      { ...golden, reportedAt: NOW.toISOString() },
      { now: NOW },
    );
    expect(
      result.requiresHumanReview,
      `${golden.id} "${golden.title}" should be flagged as safety-critical`,
    ).toBe(true);
  });

  it("does not flag ordinary reports as safety-critical", () => {
    const ordinary = GOLDEN_ISSUES.filter((g) => !g.expectSafetyFlag);
    const falsePositives = ordinary.filter(
      (g) =>
        recommendPriority({ ...g, reportedAt: NOW.toISOString() }, { now: NOW })
          .requiresHumanReview,
    );
    // Over-flagging makes the flag meaningless, so hold it to a low rate.
    expect(
      falsePositives.length / ordinary.length,
      `false safety flags: ${falsePositives.map((g) => g.id).join(", ")}`,
    ).toBeLessThanOrEqual(0.12);
  });
});
