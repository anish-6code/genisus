/**
 * Spam-suspicion tests.
 *
 * The two properties that matter most are asserted explicitly:
 *   - genuine-but-awkward complaints are not flagged (false alarms make admins
 *     ignore the flag), and
 *   - a real hazard is never buried by a spam flag.
 */

import { describe, expect, it } from "vitest";
import { assessSpam, looksLikeMash } from "@/lib/ai/spam";
import { SPAM } from "@/lib/ai/config";
import { GOLDEN_ISSUES, SPAM_CASES } from "./fixtures/golden-issues";
import type { ExistingIssue, IssueInput } from "@/types/ai";

const NOW = new Date("2026-10-10T12:00:00.000Z");

const issue = (over: Partial<IssueInput> = {}): IssueInput => ({
  title: "Water dispenser leaking near main library",
  description: "the water cooler outside the main library entrance is leaking and the floor is wet",
  location: "Main Library",
  reportedAt: NOW.toISOString(),
  ...over,
});

const prior = (over: Partial<ExistingIssue> = {}): ExistingIssue => ({
  id: "p1",
  title: "Water dispenser leaking near main library",
  description: "the water cooler outside the main library entrance is leaking and the floor is wet",
  location: "Main Library",
  category: "Plumbing",
  status: "Reported",
  reportedAt: "2026-10-10T11:30:00.000Z",
  reporterId: "student-a",
  ...over,
});

describe("keyboard-mash detection", () => {
  it.each(["asdfgh", "qwerty", "zxcvbn", "aaaaaa", "bcdfgh", "lkjhgf"])("flags %s", (word) => {
    expect(looksLikeMash(word)).toBe(true);
  });

  it.each(["leaking", "strengths", "washroom", "library", "wifi", "hostel", "projector", "rhythm"])(
    "does not flag the real word %s",
    (word) => {
      // "rhythm" has no a/e/i/o/u but does contain y, which counts as a vowel.
      expect(looksLikeMash(word)).toBe(false);
    },
  );

  it("ignores very short words", () => {
    expect(looksLikeMash("tv")).toBe(false);
    expect(looksLikeMash("hmm")).toBe(false);
  });
});

describe("content signals", () => {
  it("flags a test entry", () => {
    const r = assessSpam(issue({ title: "test", description: "testing testing" }));
    expect(r.flags.map((f) => f.code)).toContain("PLACEHOLDER_TEXT");
    expect(r.requiresAdminAttention).toBe(true);
  });

  it("flags links, phone numbers and advert phrases", () => {
    const r = assessSpam(issue({ description: "buy now at www.cheap.xyz or whatsapp me 9876543210" }));
    expect(r.flags.map((f) => f.code)).toContain("PROMOTIONAL_CONTENT");
  });

  it("does not mistake a room number for a phone number", () => {
    const r = assessSpam(issue({ description: "projector in room 204 is not working, class 10 students affected" }));
    expect(r.flags.map((f) => f.code)).not.toContain("PROMOTIONAL_CONTENT");
  });

  it("treats abusive wording as a weak signal that alone does not flag", () => {
    const r = assessSpam(
      issue({ description: "the useless management has not fixed the leaking water cooler near the library" }),
    );
    expect(r.flags.map((f) => f.code)).toContain("ABUSIVE_LANGUAGE");
    expect(r.requiresAdminAttention).toBe(false);
  });

  it("treats shouting as a weak signal that alone does not flag", () => {
    const r = assessSpam(issue({ title: "WATER COOLER LEAKING", description: "THE WATER COOLER NEAR THE LIBRARY IS LEAKING BADLY" }));
    expect(r.flags.map((f) => f.code)).toContain("ALL_CAPS");
    expect(r.requiresAdminAttention).toBe(false);
  });

  it("notes a description that only repeats the title", () => {
    const r = assessSpam(issue({ title: "Fan not working in room 204", description: "Fan not working in room 204" }));
    expect(r.flags.map((f) => f.code)).toContain("TITLE_EQUALS_DESCRIPTION");
  });

  it("explains every flag in a full sentence", () => {
    const r = assessSpam(issue({ title: "asdfgh", description: "qwertyuiop zxcvbnm" }));
    expect(r.flags.length).toBeGreaterThan(0);
    for (const flag of r.flags) {
      expect(flag.message.length).toBeGreaterThan(20);
      expect(flag.code).toMatch(/^[A-Z_]+$/);
    }
  });
});

describe("behaviour signals", () => {
  it("flags the same reporter repeating a complaint", () => {
    const r = assessSpam(issue({ reporterId: "student-a" }), { existing: [prior()], now: NOW });
    expect(r.flags.map((f) => f.code)).toContain("REPEAT_SUBMISSION");
  });

  it("does not flag a different reporter filing the same thing", () => {
    const r = assessSpam(issue({ reporterId: "student-b" }), { existing: [prior()], now: NOW });
    expect(r.flags.map((f) => f.code)).not.toContain("REPEAT_SUBMISSION");
  });

  it("does not flag the same reporter filing a different problem", () => {
    const r = assessSpam(
      issue({
        reporterId: "student-a",
        title: "Projector not working in AB1 204",
        description: "the projector in room 204 does not turn on",
        location: "AB1 Block, Room 204",
      }),
      { existing: [prior()], now: NOW },
    );
    expect(r.flags.map((f) => f.code)).not.toContain("REPEAT_SUBMISSION");
  });

  it("does not flag a repeat after the window has passed", () => {
    const old = prior({ reportedAt: new Date(NOW.getTime() - (SPAM.repeatWindowHours + 6) * 3_600_000).toISOString() });
    const r = assessSpam(issue({ reporterId: "student-a" }), { existing: [old], now: NOW });
    expect(r.flags.map((f) => f.code)).not.toContain("REPEAT_SUBMISSION");
  });

  it("flags a burst of reports from one reporter", () => {
    const burst = Array.from({ length: SPAM.burstCount - 1 }, (_, i) =>
      prior({
        id: `b${i}`,
        title: `Different problem number ${i} with the lab computer`,
        description: `unrelated description ${i} about something else entirely`,
        reportedAt: new Date(NOW.getTime() - (i + 1) * 5 * 60_000).toISOString(),
      }),
    );
    const r = assessSpam(issue({ reporterId: "student-a" }), { existing: burst, now: NOW });
    expect(r.flags.map((f) => f.code)).toContain("SUBMISSION_BURST");
  });

  it("needs a reporter id before it can judge behaviour", () => {
    const r = assessSpam(issue({ reporterId: null }), { existing: [prior()], now: NOW });
    expect(r.flags.map((f) => f.code)).not.toContain("REPEAT_SUBMISSION");
  });
});

describe("advisory only", () => {
  it("never auto-rejects, however suspicious", () => {
    const r = assessSpam(issue({ title: "asdfgh", description: "qwertyuiop zxcvbnm asdfghjkl aaaaaaa" }));
    expect(r.suspicion).toBe("high");
    expect(r.autoReject).toBe(false);
    expect(r.note.toLowerCase()).toContain("advisory");
  });

  it("combines weak signals without ever exceeding 1", () => {
    const r = assessSpam(
      issue({ title: "TEST", description: "asdfgh www.spam.xyz buy now idiot qwerty TEST TEST" }),
    );
    expect(r.score).toBeLessThanOrEqual(1);
    expect(r.score).toBeGreaterThan(0.7);
  });

  it("scores a clean complaint at zero", () => {
    expect(assessSpam(issue()).suspicion).toBe("none");
  });
});

describe("hazards are never buried", () => {
  it("caps suspicion at low for a safety-critical report with odd wording", () => {
    const r = assessSpam(
      issue({ title: "asdfgh", description: "qwerty exposed live wire zxcvbn near stairs" }),
      { safetyValue: 0.95 },
    );
    expect(r.suspicion).toBe("low");
    expect(r.requiresAdminAttention).toBe(false);
    expect(r.flags[0]?.code).toBe("HAZARD_NOT_SUPPRESSED");
  });

  it("still flags the same text when there is no hazard", () => {
    const r = assessSpam(issue({ title: "asdfgh", description: "qwerty zxcvbn asdfghjkl" }), { safetyValue: 0 });
    expect(r.requiresAdminAttention).toBe(true);
  });
});

describe("golden spam set", () => {
  it.each(SPAM_CASES.map((c) => [c.id, c] as const))("%s is classified correctly", (_id, c) => {
    const r = assessSpam({ title: c.title, description: c.description, location: c.location });
    expect(
      r.requiresAdminAttention,
      `${c.id} (${c.note ?? ""}): suspicion=${r.suspicion} score=${r.score} flags=${r.flags.map((f) => f.code).join(",")}`,
    ).toBe(c.expectFlagged);
  });

  it("never flags any of the 42 genuine campus reports", () => {
    const flagged = GOLDEN_ISSUES.filter(
      (g) =>
        assessSpam(g, { hasCampusVocabulary: g.expectedCategory !== "Other" }).requiresAdminAttention,
    );
    expect(flagged.map((g) => g.id)).toEqual([]);
  });
});
