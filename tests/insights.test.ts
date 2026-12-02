/**
 * Insights engine tests.
 *
 * These cover the analytics PS 9 asks for in sections 5.G and 6.5: most
 * reported categories, recurring locations, average resolution time,
 * unresolved counts by department, and repeated complaints about the same
 * facility.
 */

import { describe, expect, it } from "vitest";
import {
  buildInsights,
  findAgingAlerts,
  findHotspots,
  statsByCategory,
  statsByDepartment,
} from "@/lib/ai/insights";
import { INSIGHTS, PRIORITY_SLA_HOURS } from "@/lib/ai/config";
import type { InsightsIssueRow } from "@/types/ai";

const NOW = new Date("2026-10-10T12:00:00.000Z");

/** Hours before NOW, as an ISO string. */
function hoursAgo(h: number): string {
  return new Date(NOW.getTime() - h * 3_600_000).toISOString();
}

function row(over: Partial<InsightsIssueRow> = {}): InsightsIssueRow {
  return {
    id: "r1",
    title: "Water dispenser leaking",
    category: "Plumbing",
    location: "Main Library, Ground Floor",
    status: "Reported",
    priority: "Medium",
    reportedAt: hoursAgo(2),
    ...over,
  };
}

describe("totals", () => {
  const rows: InsightsIssueRow[] = [
    row({ id: "a", status: "Reported", priority: "High" }),
    row({ id: "b", status: "Assigned", priority: "Critical" }),
    row({ id: "c", status: "In Progress", priority: "Medium" }),
    row({ id: "d", status: "Resolved", priority: "Low", resolvedAt: hoursAgo(1) }),
    row({ id: "e", status: "Reported", priority: "Low", duplicateOf: "a" }),
  ];

  it("counts each status bucket", () => {
    const report = buildInsights(rows, NOW);
    expect(report.totals.total).toBe(5);
    expect(report.totals.open).toBe(4);
    expect(report.totals.inProgress).toBe(1);
    expect(report.totals.resolved).toBe(1);
  });

  it("counts open high-priority issues only", () => {
    const report = buildInsights(rows, NOW);
    // High + Critical, both still open. The resolved Low must not count.
    expect(report.totals.highPriority).toBe(2);
  });

  it("counts issues awaiting assignment", () => {
    const report = buildInsights(rows, NOW);
    expect(report.totals.awaitingAssignment).toBe(2);
  });

  it("counts linked duplicates", () => {
    const report = buildInsights(rows, NOW);
    expect(report.totals.duplicatesLinked).toBe(1);
  });

  it("handles an empty dataset", () => {
    const report = buildInsights([], NOW);
    expect(report.totals.total).toBe(0);
    expect(report.avgResolutionHours).toBeNull();
    expect(report.narrative[0]).toContain("No issues");
  });
});

describe("resolution time", () => {
  it("averages hours from report to resolution", () => {
    const rows = [
      row({ id: "a", status: "Resolved", reportedAt: hoursAgo(10), resolvedAt: hoursAgo(8) }),
      row({ id: "b", status: "Resolved", reportedAt: hoursAgo(10), resolvedAt: hoursAgo(6) }),
    ];
    expect(buildInsights(rows, NOW).avgResolutionHours).toBeCloseTo(3, 1);
  });

  it("ignores unresolved issues in the average", () => {
    const rows = [
      row({ id: "a", status: "Resolved", reportedAt: hoursAgo(10), resolvedAt: hoursAgo(8) }),
      row({ id: "b", status: "Reported", reportedAt: hoursAgo(500) }),
    ];
    expect(buildInsights(rows, NOW).avgResolutionHours).toBeCloseTo(2, 1);
  });

  it("returns null when a resolved row has no resolution timestamp", () => {
    const rows = [row({ id: "a", status: "Resolved", resolvedAt: null })];
    expect(buildInsights(rows, NOW).avgResolutionHours).toBeNull();
  });
});

describe("hotspots", () => {
  it("groups repeat reports at the same place and category", () => {
    const rows = [
      row({ id: "a", location: "Main Library, Ground Floor" }),
      row({ id: "b", location: "central library 2nd floor" }),
      row({ id: "c", location: "near the main library" }),
    ];
    const hotspots = findHotspots(rows, NOW);
    expect(hotspots).toHaveLength(1);
    expect(hotspots[0]!.count).toBe(3);
    expect(hotspots[0]!.category).toBe("Plumbing");
  });

  it("does not group different categories at one location", () => {
    const rows = [
      row({ id: "a", category: "Plumbing" }),
      row({ id: "b", category: "Plumbing" }),
      row({ id: "c", category: "Electrical" }),
      row({ id: "d", category: "Electrical" }),
    ];
    const hotspots = findHotspots(rows, NOW);
    expect(hotspots).toHaveLength(2);
  });

  it("ignores a location below the minimum report count", () => {
    const hotspots = findHotspots([row({ id: "a" })], NOW);
    expect(hotspots).toHaveLength(0);
    expect(INSIGHTS.minHotspotCount).toBeGreaterThan(1);
  });

  it("ranks an open, rising hotspot above a resolved, stale one", () => {
    const windowHours = INSIGHTS.trendWindowDays * 24;
    const rows = [
      // Rising and unresolved.
      row({ id: "a1", location: "AB1 Block Room 204", category: "Electrical", reportedAt: hoursAgo(5) }),
      row({ id: "a2", location: "AB1 Block Room 204", category: "Electrical", reportedAt: hoursAgo(20) }),
      row({ id: "a3", location: "AB1 Block Room 204", category: "Electrical", reportedAt: hoursAgo(40) }),
      // Older and fully resolved.
      row({
        id: "b1",
        location: "AB3 Block Room 105",
        category: "Electrical",
        status: "Resolved",
        reportedAt: hoursAgo(windowHours + 40),
        resolvedAt: hoursAgo(windowHours + 20),
      }),
      row({
        id: "b2",
        location: "AB3 Block Room 105",
        category: "Electrical",
        status: "Resolved",
        reportedAt: hoursAgo(windowHours + 60),
        resolvedAt: hoursAgo(windowHours + 50),
      }),
    ];
    const hotspots = findHotspots(rows, NOW);
    expect(hotspots[0]!.location).toContain("AB1");
    expect(hotspots[0]!.recurrenceScore).toBeGreaterThan(hotspots[1]!.recurrenceScore);
  });

  it("detects a rising trend", () => {
    const windowHours = INSIGHTS.trendWindowDays * 24;
    const rows = [
      row({ id: "a", reportedAt: hoursAgo(5) }),
      row({ id: "b", reportedAt: hoursAgo(10) }),
      row({ id: "c", reportedAt: hoursAgo(30) }),
      row({ id: "d", reportedAt: hoursAgo(windowHours + 10) }),
    ];
    expect(findHotspots(rows, NOW)[0]!.trend).toBe("rising");
  });

  it("explains why a location is a hotspot", () => {
    const rows = [row({ id: "a" }), row({ id: "b" }), row({ id: "c" })];
    const codes = findHotspots(rows, NOW)[0]!.reasons.map((r) => r.code);
    expect(codes).toContain("REPORT_VOLUME");
    expect(codes).toContain("UNRESOLVED_BACKLOG");
  });

  it("caps the number of hotspots returned", () => {
    const rows: InsightsIssueRow[] = [];
    for (let i = 0; i < 20; i++) {
      rows.push(row({ id: `x${i}a`, location: `AB1 Block Room ${200 + i}` }));
      rows.push(row({ id: `x${i}b`, location: `AB1 Block Room ${200 + i}` }));
    }
    expect(findHotspots(rows, NOW).length).toBeLessThanOrEqual(INSIGHTS.maxHotspots);
  });
});

describe("breakdowns", () => {
  it("summarises by category and omits empty ones", () => {
    const stats = statsByCategory([
      row({ id: "a", category: "Plumbing" }),
      row({ id: "b", category: "Plumbing" }),
      row({ id: "c", category: "Electrical", status: "Resolved", resolvedAt: hoursAgo(1) }),
    ]);
    expect(stats).toHaveLength(2);
    const plumbing = stats.find((s) => s.category === "Plumbing")!;
    expect(plumbing.count).toBe(2);
    expect(plumbing.unresolvedCount).toBe(2);
  });

  it("summarises by department", () => {
    const stats = statsByDepartment([
      row({ id: "a", department: "Plumbing and Water Supply" }),
      row({
        id: "b",
        department: "Plumbing and Water Supply",
        status: "Resolved",
        reportedAt: hoursAgo(6),
        resolvedAt: hoursAgo(2),
      }),
      row({ id: "c", department: null }),
    ]);
    expect(stats).toHaveLength(1);
    expect(stats[0]!.assigned).toBe(2);
    expect(stats[0]!.unresolved).toBe(1);
    expect(stats[0]!.avgResolutionHours).toBeCloseTo(4, 1);
  });
});

describe("aging alerts", () => {
  it("flags an open issue past its priority target", () => {
    const rows = [
      row({ id: "late", priority: "Critical", reportedAt: hoursAgo(PRIORITY_SLA_HOURS.Critical + 5) }),
      row({ id: "fine", priority: "Low", reportedAt: hoursAgo(1) }),
    ];
    const alerts = findAgingAlerts(rows, NOW);
    expect(alerts).toHaveLength(1);
    expect(alerts[0]!.issueId).toBe("late");
    expect(alerts[0]!.slaHours).toBe(PRIORITY_SLA_HOURS.Critical);
  });

  it("never flags a resolved issue", () => {
    const rows = [
      row({
        id: "done",
        priority: "Critical",
        status: "Resolved",
        reportedAt: hoursAgo(900),
        resolvedAt: hoursAgo(1),
      }),
    ];
    expect(findAgingAlerts(rows, NOW)).toHaveLength(0);
  });

  it("ranks by how badly the target was overrun, not by raw age", () => {
    const rows = [
      // 3 days late on a 4-hour target: a 19x overrun.
      row({ id: "critical", priority: "Critical", reportedAt: hoursAgo(76) }),
      // 3 weeks late on a 168-hour target: a 3x overrun.
      row({ id: "low", priority: "Low", reportedAt: hoursAgo(504) }),
    ];
    const alerts = findAgingAlerts(rows, NOW);
    expect(alerts[0]!.issueId).toBe("critical");
    expect(alerts[1]!.ageHours).toBeGreaterThan(alerts[0]!.ageHours);
  });
});

describe("narrative", () => {
  it("names the most reported category with a share", () => {
    const rows = [
      row({ id: "a", category: "Plumbing" }),
      row({ id: "b", category: "Plumbing" }),
      row({ id: "c", category: "Electrical" }),
    ];
    const text = buildInsights(rows, NOW).narrative.join(" ");
    expect(text).toContain("Plumbing");
    expect(text).toMatch(/\d+%/);
  });

  it("mentions the top hotspot", () => {
    const rows = [row({ id: "a" }), row({ id: "b" }), row({ id: "c" })];
    expect(buildInsights(rows, NOW).narrative.join(" ")).toContain("ibrary");
  });

  it("mentions unassigned reports", () => {
    const rows = [row({ id: "a", status: "Reported", department: null })];
    expect(buildInsights(rows, NOW).narrative.join(" ")).toContain("department assignment");
  });

  it("produces readable sentences, not fragments", () => {
    const rows = [row({ id: "a" }), row({ id: "b" })];
    for (const line of buildInsights(rows, NOW).narrative) {
      expect(line.endsWith(".")).toBe(true);
      expect(line.length).toBeGreaterThan(10);
    }
  });
});

describe("robustness", () => {
  it("survives unparseable timestamps", () => {
    const rows = [
      row({ id: "a", reportedAt: "not-a-date" }),
      row({ id: "b", status: "Resolved", resolvedAt: "also-not-a-date" }),
    ];
    expect(() => buildInsights(rows, NOW)).not.toThrow();
  });

  it("survives blank locations", () => {
    const rows = [row({ id: "a", location: "" }), row({ id: "b", location: "" })];
    const report = buildInsights(rows, NOW);
    expect(report.hotspots[0]!.location).toBe("Unspecified location");
  });
});
