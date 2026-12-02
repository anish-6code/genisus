/**
 * Duplicate detection tests.
 *
 * The negative cases carry more weight than the positive ones. A detector that
 * links every "projector not working" report would be worse than having none,
 * because an administrator would stop trusting the suggestions - and that
 * failure is very visible in a live demo.
 */

import { describe, expect, it } from "vitest";
import { findDuplicates, selectCandidates } from "@/lib/ai/duplicates";
import { DUPLICATES } from "@/lib/ai/config";
import { DUPLICATE_PAIRS } from "./fixtures/golden-issues";
import type { ExistingIssue, IssueInput } from "@/types/ai";

const NOW = new Date("2026-10-10T12:00:00.000Z");
const RECENT = "2026-10-10T09:00:00.000Z";

function existing(over: Partial<ExistingIssue> = {}): ExistingIssue {
  return {
    id: "e1",
    title: "Water dispenser leaking near main library",
    description:
      "the water cooler outside the main library entrance is leaking continuously and water is spreading on the floor",
    location: "Main Library, Ground Floor Entrance",
    category: "Plumbing",
    status: "Reported",
    reportedAt: RECENT,
    ...over,
  };
}

function incoming(over: Partial<IssueInput> = {}): IssueInput {
  return {
    title: "Leaking water cooler at library entrance",
    description:
      "water is coming out of the drinking water unit near the library door, the floor is wet",
    location: "Main Library Entrance",
    category: "Plumbing",
    reportedAt: NOW.toISOString(),
    ...over,
  };
}

describe("candidate filtering", () => {
  it("ignores resolved issues", () => {
    const candidates = selectCandidates(
      incoming(),
      [existing({ status: "Resolved" })],
      NOW,
    );
    expect(candidates).toHaveLength(0);
  });

  it("ignores issues already linked to a parent", () => {
    const candidates = selectCandidates(
      incoming(),
      [existing({ duplicateOf: "parent-1" })],
      NOW,
    );
    expect(candidates).toHaveLength(0);
  });

  it("ignores issues older than the lookback window", () => {
    const old = new Date(
      NOW.getTime() - (DUPLICATES.lookbackDays + 5) * 86_400_000,
    ).toISOString();
    const candidates = selectCandidates(
      incoming(),
      [existing({ reportedAt: old })],
      NOW,
    );
    expect(candidates).toHaveLength(0);
  });

  it("never compares an issue with itself", () => {
    const candidates = selectCandidates(
      incoming({ id: "e1" }),
      [existing({ id: "e1" })],
      NOW,
    );
    expect(candidates).toHaveLength(0);
  });

  it("keeps open issues inside the window", () => {
    const candidates = selectCandidates(
      incoming(),
      [existing(), existing({ id: "e2", status: "In Progress" })],
      NOW,
    );
    expect(candidates).toHaveLength(2);
  });
});

describe("the PS 9 demo scenario", () => {
  it("flags the second leaking-dispenser report as a likely duplicate", () => {
    const report = findDuplicates(incoming(), [existing()], { now: NOW });
    expect(report.best).not.toBeNull();
    expect(report.best!.issueId).toBe("e1");
    expect(report.best!.verdict).toBe("likely_duplicate");
    expect(report.best!.score).toBeGreaterThanOrEqual(DUPLICATES.likelyThreshold);
  });

  it("explains the match in terms an administrator can check", () => {
    const report = findDuplicates(incoming(), [existing()], { now: NOW });
    const codes = report.best!.reasons.map((r) => r.code);
    expect(codes).toContain("SAME_ASSET");
    expect(codes).toContain("LOCATION_MATCH");
    const asset = report.best!.reasons.find((r) => r.code === "SAME_ASSET");
    expect(asset!.evidence).toContain("water dispenser");
  });

  it("returns a per-signal breakdown", () => {
    const report = findDuplicates(incoming(), [existing()], { now: NOW });
    const s = report.best!.signals;
    expect(s.descriptionSimilarity).toBeGreaterThan(0);
    expect(s.titleSimilarity).toBeGreaterThan(0);
    expect(s.locationMatch).toBeGreaterThan(0.5);
    expect(s.categoryMatch).toBe(1);
    expect(s.timeProximity).toBeGreaterThan(0.9);
  });

  it("always requires administrator confirmation", () => {
    const report = findDuplicates(incoming(), [existing()], { now: NOW });
    expect(report.matches.every((m) => m.requiresConfirmation === true)).toBe(true);
  });
});

describe("guarding against false positives", () => {
  it("does not link identical wording in two different blocks", () => {
    const report = findDuplicates(
      incoming({
        title: "Projector not working in AB3 105",
        description: "the projector in room 105 is not turning on at all",
        location: "AB3 Block, Room 105",
        category: "Classroom Equipment",
      }),
      [
        existing({
          title: "Projector not working in AB1 204",
          description: "the projector in room 204 is not turning on at all",
          location: "AB1 Block, Room 204",
          category: "Classroom Equipment",
        }),
      ],
      { now: NOW },
    );
    const verdict = report.best?.verdict;
    expect(verdict === "likely_duplicate").toBe(false);
  });

  it("does not link two different assets in the same room", () => {
    const report = findDuplicates(
      incoming({
        title: "Projector not working in classroom",
        description: "projector is not working in the class room, cannot see slides",
        location: "AB2 Block, Room 115",
        category: "Classroom Equipment",
      }),
      [
        existing({
          title: "Fan not working in classroom",
          description: "ceiling fan is not working in the class room, very hot",
          location: "AB2 Block, Room 115",
          category: "Electrical",
        }),
      ],
      { now: NOW },
    );
    expect(report.best?.verdict === "likely_duplicate").toBe(false);
  });

  it("does not link the same asset on different floors", () => {
    const report = findDuplicates(
      incoming({
        title: "Tap leaking in girls hostel third floor",
        description: "tap in the washbasin area is dripping continuously, water wasted",
        location: "Girls Hostel, 3rd Floor",
        category: "Plumbing",
      }),
      [
        existing({
          title: "Tap leaking in girls hostel first floor",
          description: "tap in the common washbasin area keeps dripping, water wasted",
          location: "Girls Hostel, 1st Floor",
          category: "Plumbing",
        }),
      ],
      { now: NOW },
    );
    expect(report.best?.verdict === "likely_duplicate").toBe(false);
  });

  it("reports nothing at all for unrelated issues", () => {
    const report = findDuplicates(
      incoming({
        title: "Washroom not cleaned in AB3",
        description: "the washroom on the third floor has not been cleaned, foul smell",
        location: "AB3 Block, 3rd Floor Washroom",
        category: "Cleanliness and Hygiene",
      }),
      [
        existing({
          title: "Tube light not working in CSE lab",
          description: "tube light above the third row is not working since two days",
          location: "AB2 Block, CSE Lab 305",
          category: "Electrical",
        }),
      ],
      { now: NOW },
    );
    expect(report.best).toBeNull();
    expect(report.matches).toHaveLength(0);
  });

  it("explains why a location mismatch weakened the score", () => {
    const report = findDuplicates(
      incoming({
        title: "Projector not working in AB3 105",
        description: "the projector in room 105 is not turning on at all",
        location: "AB3 Block, Room 105",
        category: "Classroom Equipment",
      }),
      [
        existing({
          title: "Projector not working in AB1 204",
          description: "the projector in room 204 is not turning on at all",
          location: "AB1 Block, Room 204",
          category: "Classroom Equipment",
        }),
      ],
      { now: NOW },
    );
    if (report.best) {
      const codes = report.best.reasons.map((r) => r.code);
      expect(
        codes.includes("LOCATION_MISMATCH") || codes.includes("CROSS_LOCATION_ALLOWED"),
      ).toBe(true);
    }
  });
});

describe("safety handling", () => {
  it("marks pairs involving a hazard as do-not-auto-merge", () => {
    const report = findDuplicates(
      incoming({
        title: "Exposed wire in AB1 corridor",
        description: "there is an exposed wire hanging near the socket in the corridor",
        location: "AB1 Block, 2nd Floor Corridor",
        category: "Electrical",
      }),
      [
        existing({
          title: "Exposed wire near AB1 corridor socket",
          description: "an exposed wire is hanging from the switch board in the corridor",
          location: "AB1 Block, 2nd Floor, Corridor",
          category: "Electrical",
        }),
      ],
      { now: NOW },
    );
    expect(report.best).not.toBeNull();
    expect(report.best!.doNotAutoMerge).toBe(true);
  });

  it("does not set the flag for ordinary pairs", () => {
    const report = findDuplicates(incoming(), [existing()], { now: NOW });
    // The demo pair mentions a wet floor, which is a slip hazard, so this
    // asserts the flag on a genuinely mundane pair instead.
    const mundane = findDuplicates(
      incoming({
        title: "LAN port not working at my desk",
        description: "the ethernet port at my desk is not giving any connection",
        location: "AB1 Block, Project Lab",
        category: "Internet and Connectivity",
      }),
      [
        existing({
          title: "LAN port dead in project lab",
          description: "ethernet port is not giving connection in the project lab",
          location: "AB1 Block, Project Lab",
          category: "Internet and Connectivity",
        }),
      ],
      { now: NOW },
    );
    expect(mundane.best).not.toBeNull();
    expect(mundane.best!.doNotAutoMerge).toBe(false);
    expect(report.matches.length).toBeGreaterThan(0);
  });
});

describe("ranking and limits", () => {
  it("returns matches sorted by descending score", () => {
    const report = findDuplicates(
      incoming(),
      [
        existing({ id: "a" }),
        existing({
          id: "b",
          title: "Water cooler problem at library",
          description: "the cooler near the library is not giving cold water",
        }),
        existing({
          id: "c",
          title: "Water dispenser leaking at library door",
          description: "water leaking from the dispenser at the library entrance, floor wet",
        }),
      ],
      { now: NOW },
    );
    for (let i = 1; i < report.matches.length; i++) {
      expect(report.matches[i - 1]!.score).toBeGreaterThanOrEqual(
        report.matches[i]!.score,
      );
    }
  });

  it("respects the maxMatches limit", () => {
    const many = Array.from({ length: 12 }, (_, i) =>
      existing({ id: `e${i}` }),
    );
    const report = findDuplicates(incoming(), many, { now: NOW, maxMatches: 3 });
    expect(report.matches).toHaveLength(3);
    expect(report.comparedCount).toBe(12);
  });

  it("reports how many issues were actually compared", () => {
    const report = findDuplicates(
      incoming(),
      [existing(), existing({ id: "e2", status: "Resolved" })],
      { now: NOW },
    );
    // The resolved one is filtered out before comparison.
    expect(report.comparedCount).toBe(1);
  });

  it("handles an empty candidate list", () => {
    const report = findDuplicates(incoming(), [], { now: NOW });
    expect(report.matches).toHaveLength(0);
    expect(report.best).toBeNull();
    expect(report.comparedCount).toBe(0);
  });
});

describe("recency", () => {
  it("scores a report filed minutes later above one filed weeks later", () => {
    const close = findDuplicates(incoming(), [existing({ reportedAt: RECENT })], {
      now: NOW,
    });
    const far = findDuplicates(
      incoming(),
      [existing({ reportedAt: "2026-09-18T09:00:00.000Z" })],
      { now: NOW },
    );
    expect(close.best!.score).toBeGreaterThan(far.best!.score);
  });
});

describe("golden duplicate pairs", () => {
  it.each(DUPLICATE_PAIRS.map((p) => [p.id, p] as const))(
    "%s is classified correctly",
    (_id, pair) => {
      const report = findDuplicates(
        { ...pair.incoming, reportedAt: NOW.toISOString() },
        [
          {
            id: "candidate",
            ...pair.existing,
            status: "Reported",
            reportedAt: RECENT,
          },
        ],
        { now: NOW },
      );

      const treatedAsDuplicate = report.best?.verdict === "likely_duplicate";
      expect(
        treatedAsDuplicate,
        `${pair.id}: expected duplicate=${pair.expectDuplicate}, got verdict=${
          report.best?.verdict ?? "none"
        } score=${report.best?.score ?? 0}${pair.note ? ` (${pair.note})` : ""}`,
      ).toBe(pair.expectDuplicate);
    },
  );
});

describe("determinism", () => {
  it("returns identical results for identical input", () => {
    const a = findDuplicates(incoming(), [existing()], { now: NOW });
    const b = findDuplicates(incoming(), [existing()], { now: NOW });
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });
});
