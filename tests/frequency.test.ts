/**
 * Frequency analysis and headline-score tests.
 */

import { describe, expect, it } from "vitest";
import { assessFrequency, frequencyScore } from "@/lib/ai/frequency";
import { deriveScores } from "@/lib/ai/scores";
import { recommendPriority } from "@/lib/ai/priority";
import { analyzeIssueSync } from "@/lib/ai/analyze";
import { FREQUENCY } from "@/lib/ai/config";
import { GOLDEN_ISSUES } from "./fixtures/golden-issues";
import type { ExistingIssue, IssueInput } from "@/types/ai";

const NOW = new Date("2026-10-10T12:00:00.000Z");
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3_600_000).toISOString();
const daysAgo = (d: number) => hoursAgo(d * 24);

const input: IssueInput = {
  title: "Tap leaking in girls hostel",
  description: "the tap in the common washbasin area keeps dripping",
  location: "Girls Hostel, 1st Floor",
  reportedAt: NOW.toISOString(),
};

function earlier(over: Partial<ExistingIssue> = {}): ExistingIssue {
  return {
    id: `e${Math.random().toString(36).slice(2, 8)}`,
    title: "Tap leaking in girls hostel",
    description: "tap in the washbasin area is dripping continuously",
    location: "Girls Hostel, 1st Floor",
    category: "Plumbing",
    status: "Resolved",
    reportedAt: daysAgo(10),
    ...over,
  };
}

describe("frequency score curve", () => {
  it("is zero for no reports and rises with the count", () => {
    expect(frequencyScore(0)).toBe(0);
    expect(frequencyScore(1)).toBeGreaterThan(0);
    expect(frequencyScore(3)).toBeGreaterThan(frequencyScore(1));
  });

  it("saturates rather than growing without bound", () => {
    expect(frequencyScore(50)).toBeLessThanOrEqual(100);
    expect(frequencyScore(10) - frequencyScore(5)).toBeLessThan(frequencyScore(2) - frequencyScore(1));
  });
});

describe("assessFrequency", () => {
  it("reports a first-time problem as such", () => {
    const r = assessFrequency(input, "Plumbing", [], NOW);
    expect(r.similarCount).toBe(0);
    expect(r.score).toBe(0);
    expect(r.reasons[0]?.code).toBe("FIRST_REPORT");
  });

  it("counts earlier complaints about the same problem at the same place", () => {
    const r = assessFrequency(input, "Plumbing", [earlier(), earlier({ reportedAt: daysAgo(25) })], NOW);
    expect(r.similarCount).toBe(2);
    expect(r.last30Days).toBe(2);
    expect(r.score).toBeGreaterThan(30);
  });

  it("includes resolved complaints, because a problem that keeps coming back is the point", () => {
    const r = assessFrequency(input, "Plumbing", [earlier({ status: "Resolved" })], NOW);
    expect(r.similarCount).toBe(1);
    expect(r.reasons.map((x) => x.code)).toContain("FIXED_BEFORE");
  });

  it("includes complaints already linked as duplicates", () => {
    const r = assessFrequency(input, "Plumbing", [earlier({ duplicateOf: "other" })], NOW);
    expect(r.similarCount).toBe(1);
  });

  it("ignores the same problem somewhere else", () => {
    const r = assessFrequency(
      input,
      "Plumbing",
      [earlier({ location: "Boys Hostel, 3rd Floor" }), earlier({ location: "AB2 Block, Ground Floor" })],
      NOW,
    );
    expect(r.similarCount).toBe(0);
  });

  it("ignores a different kind of problem at the same place", () => {
    const r = assessFrequency(
      input,
      "Plumbing",
      [earlier({ category: "Electrical", title: "Fan not working", description: "ceiling fan is not working" })],
      NOW,
    );
    expect(r.similarCount).toBe(0);
  });

  it("ignores a different fault in the same category and place", () => {
    const r = assessFrequency(
      input,
      "Plumbing",
      [earlier({ title: "No hot water", description: "geyser not heating the water", location: "Girls Hostel, 1st Floor" })],
      NOW,
    );
    expect(r.similarCount).toBe(0);
  });

  it("ignores complaints outside the lookback window", () => {
    const r = assessFrequency(
      input,
      "Plumbing",
      [earlier({ reportedAt: daysAgo(FREQUENCY.lookbackDays + 5) })],
      NOW,
    );
    expect(r.similarCount).toBe(0);
  });

  it("never counts the complaint itself", () => {
    const r = assessFrequency({ ...input, id: "same" }, "Plumbing", [earlier({ id: "same" })], NOW);
    expect(r.similarCount).toBe(0);
  });

  it("scores a recent cluster above the same count spread out", () => {
    const recent = assessFrequency(
      input,
      "Plumbing",
      [earlier({ reportedAt: daysAgo(1) }), earlier({ reportedAt: daysAgo(3) })],
      NOW,
    );
    const spread = assessFrequency(
      input,
      "Plumbing",
      [earlier({ reportedAt: daysAgo(20) }), earlier({ reportedAt: daysAgo(40) })],
      NOW,
    );
    expect(recent.score).toBeGreaterThan(spread.score);
    expect(recent.reasons.map((x) => x.code)).toContain("RECENT_CLUSTER");
  });

  it("separates still-open from resolved", () => {
    const r = assessFrequency(
      input,
      "Plumbing",
      [earlier({ status: "Resolved" }), earlier({ status: "In Progress", reportedAt: daysAgo(2) })],
      NOW,
    );
    expect(r.unresolvedCount).toBe(1);
  });

  it("lists related ids newest first", () => {
    const r = assessFrequency(
      input,
      "Plumbing",
      [earlier({ id: "old", reportedAt: daysAgo(20) }), earlier({ id: "new", reportedAt: daysAgo(2) })],
      NOW,
    );
    expect(r.relatedIssueIds).toEqual(["new", "old"]);
  });

  it("never exceeds 100", () => {
    const many = Array.from({ length: 40 }, (_, i) => earlier({ id: `m${i}`, reportedAt: daysAgo(1) }));
    expect(assessFrequency(input, "Plumbing", many, NOW).score).toBeLessThanOrEqual(100);
  });
});

describe("headline scores", () => {
  const hazard: IssueInput = {
    title: "Exposed wire near AB1 corridor socket",
    description: "an exposed wire hangs from the switch board in the corridor, students touch it",
    location: "AB1 Block, 2nd Floor, Corridor",
    reportedAt: NOW.toISOString(),
  };

  it("returns all four scores in 0..100 with reasons", () => {
    const a = analyzeIssueSync(hazard, { now: NOW });
    for (const key of ["severity", "safetyRisk", "urgency", "frequency"] as const) {
      expect(a.scores[key].score).toBeGreaterThanOrEqual(0);
      expect(a.scores[key].score).toBeLessThanOrEqual(100);
      expect(a.scores[key].reasons.length).toBeGreaterThan(0);
    }
  });

  it("scores a hazard high on safety and severity", () => {
    const a = analyzeIssueSync(hazard, { now: NOW });
    expect(a.scores.safetyRisk.score).toBeGreaterThanOrEqual(90);
    expect(a.scores.severity.score).toBeGreaterThan(a.scores.urgency.score);
  });

  it("scores an exam-time outage high on urgency but low on safety", () => {
    const a = analyzeIssueSync(
      {
        title: "Projector shows no signal during lab exam",
        description: "hdmi cable of the projector is loose and shows no signal. our lab exam is going on",
        location: "AB2 Block, Lab 210",
        reportedAt: NOW.toISOString(),
      },
      { now: NOW },
    );
    expect(a.scores.urgency.score).toBeGreaterThanOrEqual(50);
    expect(a.scores.safetyRisk.score).toBe(0);
  });

  it("scores a routine fault low on everything", () => {
    const a = analyzeIssueSync(
      { title: "LAN port not working", description: "ethernet port at my desk gives no connection", location: "AB1 Block, Project Lab", reportedAt: NOW.toISOString() },
      { now: NOW },
    );
    expect(a.scores.safetyRisk.score).toBe(0);
    expect(a.scores.frequency.score).toBe(0);
    expect(a.scores.urgency.score).toBeLessThan(25);
  });

  it("is consistent with the priority model it explains", () => {
    const p = recommendPriority(hazard, { now: NOW });
    const a = analyzeIssueSync(hazard, { now: NOW });
    expect(a.priority.score).toBe(p.score);
    expect(a.scores.safetyRisk.score).toBe(
      Math.round(p.factors.find((f) => f.key === "safetyRisk")!.value * 1000) / 10,
    );
  });

  it("carries the frequency score through unchanged", () => {
    const frequency = assessFrequency(
      { ...GOLDEN_ISSUES[8]! },
      "Plumbing",
      [earlier({ title: GOLDEN_ISSUES[8]!.title, description: GOLDEN_ISSUES[8]!.description, location: GOLDEN_ISSUES[8]!.location })],
      NOW,
    );
    const scores = deriveScores(recommendPriority(GOLDEN_ISSUES[8]!, { now: NOW }), frequency);
    expect(scores.frequency.score).toBe(frequency.score);
  });

  it("raises the frequency score in a full analysis when history exists", () => {
    const history = [earlier({ reportedAt: daysAgo(2) }), earlier({ reportedAt: daysAgo(5) }), earlier({ reportedAt: daysAgo(9) })];
    const fresh = analyzeIssueSync(input, { now: NOW, existingIssues: [] });
    const repeated = analyzeIssueSync(input, { now: NOW, existingIssues: history });
    expect(repeated.scores.frequency.score).toBeGreaterThan(fresh.scores.frequency.score);
    expect(repeated.frequency.similarCount).toBe(3);
  });
});
