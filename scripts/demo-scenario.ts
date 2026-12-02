/**
 * The PS 9 demonstration scenario, executed end to end.
 *
 *     npm run ai:demo
 *
 * PS 9 section 10 specifies the exact story to demonstrate:
 *
 *   1. A student reports a leaking water dispenser near the main library.
 *      CampusFix suggests the Plumbing category and a suitable priority.
 *   2. Another student reports the same problem. The system identifies the
 *      first report as a possible duplicate.
 *   3. An authorised user reviews and links them. The administrator assigns
 *      the main issue to a department and moves it to In Progress.
 *   4. After the repair the administrator marks it Resolved with a note.
 *   5. The original reporter sees the status and history; dashboard
 *      statistics update.
 *
 * Steps 1 and 2 are the AI module's work, so this script drives them for real
 * and prints what the UI will show. Steps 3 to 5 are database transitions
 * owned by Members 2 and 3; this script shows the analytics the module
 * produces once those transitions have happened.
 *
 * Useful during the hackathon for two reasons: it proves the intelligent
 * features work without the browser, and it is a rehearsal script - the
 * printed commentary is close to what you would actually say to a judge.
 *
 * Runs offline on the rule engines unless GEMINI_API_KEY is set.
 */

import { analyzeIssue, setProvider } from "@/lib/ai/analyze";
import { buildInsights } from "@/lib/ai/insights";
import { isLlmEnabled } from "@/lib/ai/config";
import { NullProvider } from "@/lib/ai/providers/provider";
import type { ExistingIssue, InsightsIssueRow, IssueInput } from "@/types/ai";

const NOW = new Date("2026-10-10T12:00:00.000Z");

const line = "-".repeat(76);
const heavy = "=".repeat(76);

function header(step: string, title: string): void {
  console.log(`\n${heavy}\n  ${step}  ${title}\n${heavy}`);
}

function field(label: string, value: string): void {
  console.log(`   ${label.padEnd(14)} ${value}`);
}

if (!isLlmEnabled()) {
  setProvider(new NullProvider());
}

async function main(): Promise<void> {
  console.log(`\n${heavy}`);
  console.log("  CampusFix - PS 9 demonstration scenario");
  console.log(
    `  Engine mode: ${isLlmEnabled() ? "hybrid (rules + language model)" : "rules only (no API key configured)"}`,
  );
  console.log(heavy);
  console.log(
    "\n  Note: every report below is sample data written for this walkthrough.\n" +
      "  None of it is a real complaint from any campus.",
  );

  /* ------------------------------------------------------------------------
   * Step 1 - the first student reports the leak
   * --------------------------------------------------------------------- */

  header("STEP 1", "A student reports a leaking water dispenser");

  const firstReport: IssueInput = {
    id: "00000000-0000-4000-8000-000000000001",
    title: "Water dispenser leaking near main library",
    description:
      "the water cooler outside the main library entrance is leaking continuously. water is spreading on the floor and the floor has become slippery",
    location: "Main Library, Ground Floor Entrance",
    reportedAt: NOW.toISOString(),
    hasImage: true,
  };

  field("Reported by", "Student (sample account)");
  field("Title", firstReport.title);
  field("Location", firstReport.location);
  field("Photo", "attached");
  console.log(`\n   "${firstReport.description}"`);

  const firstAnalysis = await analyzeIssue(firstReport, {
    existingIssues: [],
    now: NOW,
    skipCache: true,
  });

  console.log(`\n${line}\n   WHAT CAMPUSFIX SUGGESTS\n${line}`);
  field(
    "Category",
    `${firstAnalysis.category.category}   (confidence ${firstAnalysis.category.confidence})`,
  );
  field(
    "Priority",
    `${firstAnalysis.priority.priority}   (score ${firstAnalysis.priority.score}/100)`,
  );
  field("Department", firstAnalysis.department.department);
  field(
    "Safety",
    firstAnalysis.priority.requiresHumanReview
      ? "FLAGGED - requires prompt human review"
      : "no hazard detected",
  );

  const s = firstAnalysis.scores;
  field(
    "Scores",
    `severity ${s.severity.score}  safety ${s.safetyRisk.score}  urgency ${s.urgency.score}  frequency ${s.frequency.score}`,
  );
  field(
    "Spam check",
    `${firstAnalysis.spam.suspicion} suspicion (advisory only, nothing is rejected automatically)`,
  );

  console.log("\n   Why this priority - the factor breakdown:\n");
  console.log(
    `   ${"factor".padEnd(32)} ${"value".padStart(6)} ${"weight".padStart(7)} ${"points".padStart(7)}`,
  );
  for (const factor of firstAnalysis.priority.factors) {
    console.log(
      `   ${factor.label.padEnd(32)} ${factor.value.toFixed(2).padStart(6)} ` +
        `${factor.weight.toFixed(2).padStart(7)} ${factor.contribution.toFixed(1).padStart(7)}`,
    );
  }
  console.log(
    `   ${"".padEnd(32)} ${"".padStart(6)} ${"total".padStart(7)} ${firstAnalysis.priority.score
      .toFixed(1)
      .padStart(7)}`,
  );

  console.log("\n   In words:\n");
  for (const reason of firstAnalysis.priority.reasons.slice(0, 4)) {
    console.log(`     - ${reason.message}`);
  }

  if (firstAnalysis.priority.safetyFloorApplied) {
    const floor = firstAnalysis.priority.safetyFloorApplied;
    console.log(
      `\n   Safety floor applied: ${floor.from} -> ${floor.to}. ` +
        "The AI may raise urgency on a hazard; it may never lower it.",
    );
  }

  /* ------------------------------------------------------------------------
   * Step 2 - a second student reports the same problem
   * --------------------------------------------------------------------- */

  header("STEP 2", "A second student reports the same problem");

  // The first report is now a row in the database.
  const storedFirst: ExistingIssue = {
    id: firstReport.id!,
    title: firstReport.title,
    description: firstReport.description,
    location: firstReport.location,
    category: firstAnalysis.category.category,
    status: "Reported",
    priority: firstAnalysis.priority.priority,
    reportedAt: firstReport.reportedAt!,
  };

  const secondReport: IssueInput = {
    id: "00000000-0000-4000-8000-000000000002",
    title: "Leaking water cooler at library entrance",
    description:
      "water is coming out of the drinking water unit near the library door, the floor is wet and someone could slip",
    location: "Main Library Entrance",
    reportedAt: new Date(NOW.getTime() + 11 * 60_000).toISOString(),
  };

  field("Title", secondReport.title);
  field("Location", secondReport.location);
  field("Filed", "11 minutes after the first report");
  console.log(`\n   "${secondReport.description}"`);

  const secondAnalysis = await analyzeIssue(secondReport, {
    existingIssues: [storedFirst],
    now: new Date(NOW.getTime() + 11 * 60_000),
    skipCache: true,
  });

  console.log(`\n${line}\n   DUPLICATE DETECTION\n${line}`);

  const match = secondAnalysis.duplicates.best;
  if (!match) {
    console.log("   No duplicate found - the demo scenario did not reproduce.");
    process.exitCode = 1;
    return;
  }

  field("Verdict", match.verdict.replace(/_/g, " "));
  field("Similarity", `${(match.score * 100).toFixed(1)}%`);
  field("Matches", `"${match.title}"`);
  field("Compared against", `${secondAnalysis.duplicates.comparedCount} open report(s)`);

  console.log("\n   Signal breakdown:\n");
  const signals: Array<[string, number]> = [
    ["description similarity", match.signals.descriptionSimilarity],
    ["title similarity", match.signals.titleSimilarity],
    ["same physical item", match.signals.assetOverlap],
    ["location match", match.signals.locationMatch],
    ["category match", match.signals.categoryMatch],
    ["reported close in time", match.signals.timeProximity],
  ];
  for (const [label, value] of signals) {
    const bars = "#".repeat(Math.round(value * 20)).padEnd(20, ".");
    console.log(`     ${label.padEnd(24)} ${bars} ${value.toFixed(2)}`);
  }

  console.log("\n   Why, in words:\n");
  for (const reason of match.reasons.slice(0, 4)) {
    console.log(`     - ${reason.message}`);
  }

  console.log(
    `\n   Shared terms: ${match.sharedTerms.join(", ")}` +
      `\n\n   Requires administrator confirmation: ${match.requiresConfirmation}` +
      `\n   Safe to auto-merge: ${match.doNotAutoMerge ? "NO - a hazard is involved" : "yes, once confirmed"}`,
  );
  console.log(
    "\n   Note what the system does NOT do: it does not discard the second\n" +
      "   report, and it does not merge anything on its own. PS 9 requires a\n" +
      "   confirmed duplicate to be linked to a main issue, with a human\n" +
      "   deciding. This is a suggestion, with its evidence attached.",
  );

  /* ------------------------------------------------------------------------
   * Step 2b - the negative case, which is the harder one
   * --------------------------------------------------------------------- */

  header("STEP 2b", "The same wording in a different place is NOT a duplicate");

  const unrelated = await analyzeIssue(
    {
      title: "Water cooler leaking in AB3 block",
      description:
        "the water cooler on the third floor of ab3 block is leaking and the floor is wet",
      location: "AB3 Block, 3rd Floor",
      reportedAt: NOW.toISOString(),
    },
    { existingIssues: [storedFirst], now: NOW, skipCache: true },
  );

  console.log(
    "   A report with almost identical wording, but in AB3 block rather than\n" +
      "   at the library:\n",
  );
  field(
    "Verdict",
    unrelated.duplicates.best
      ? `${unrelated.duplicates.best.verdict.replace(/_/g, " ")} (${(
          unrelated.duplicates.best.score * 100
        ).toFixed(1)}%)`
      : "no match reported",
  );
  if (unrelated.duplicates.best) {
    const guard = unrelated.duplicates.best.reasons.find(
      (r) => r.code === "LOCATION_MISMATCH" || r.code === "CROSS_LOCATION_ALLOWED",
    );
    if (guard) console.log(`\n     - ${guard.message}`);
  }
  console.log(
    "\n   This is the case that matters: two technicians, two jobs. Linking\n" +
      "   them would be a visible failure, so location can veto a text match.",
  );

  /* ------------------------------------------------------------------------
   * Step 2c - frequency and spam, the other two admin-review aids
   * --------------------------------------------------------------------- */

  header("STEP 2c", "Frequency and spam checks the admin sees");

  console.log(`   Frequency for the second report: score ${secondAnalysis.scores.frequency.score}/100`);
  for (const reason of secondAnalysis.frequency.reasons) console.log(`     - ${reason.message}`);

  const junk = await analyzeIssue(
    {
      title: "asdfgh",
      description: "qwertyuiop zxcvbnm asdfghjkl",
      location: "x",
      reportedAt: NOW.toISOString(),
    },
    { existingIssues: [], now: NOW, skipCache: true },
  );
  console.log(`\n   A keyboard-mash submission: ${junk.spam.suspicion} suspicion`);
  for (const flag of junk.spam.flags.slice(0, 2)) console.log(`     - ${flag.message}`);
  console.log(`     ${junk.spam.note}`);

  const sneaky = await analyzeIssue(
    {
      title: "EXPOSED WIRE!!!",
      description: "exposed live wire asdfgh near the stairs, someone will get electric shock",
      location: "AB1 Block",
      reportedAt: NOW.toISOString(),
    },
    { existingIssues: [], now: NOW, skipCache: true },
  );
  console.log(
    `\n   Odd wording but a real hazard: spam ${sneaky.spam.suspicion}, ` +
      `safety review ${sneaky.priority.requiresHumanReview ? "REQUIRED" : "not required"}`,
  );
  console.log("     A spam flag can never bury a genuine danger.");

  /* ------------------------------------------------------------------------
   * Steps 3-5 - the workflow, and the analytics it produces
   * --------------------------------------------------------------------- */

  header("STEPS 3-5", "Linking, assignment, resolution and the dashboard");

  console.log(
    "   Members 2 and 3 own these database transitions:\n\n" +
      "     Reported  ->  Assigned  ->  In Progress  ->  Resolved\n\n" +
      "   The administrator confirms the link, assigns Plumbing and Water\n" +
      "   Supply, and after the repair adds a resolution note. Below is the\n" +
      "   analytics this module produces from the resulting rows.\n",
  );

  const resolvedAt = new Date(NOW.getTime() + 3 * 3_600_000).toISOString();

  const history: InsightsIssueRow[] = [
    {
      id: storedFirst.id,
      title: storedFirst.title,
      category: "Plumbing",
      location: storedFirst.location,
      status: "Resolved",
      priority: firstAnalysis.priority.priority,
      department: "Plumbing and Water Supply",
      reportedAt: storedFirst.reportedAt,
      resolvedAt,
    },
    {
      id: secondReport.id!,
      title: secondReport.title,
      category: "Plumbing",
      location: secondReport.location,
      status: "Resolved",
      priority: firstAnalysis.priority.priority,
      department: "Plumbing and Water Supply",
      reportedAt: secondReport.reportedAt!,
      resolvedAt,
      duplicateOf: storedFirst.id,
    },
    // Earlier reports at the same spot, which is what makes it a hotspot.
    {
      id: "00000000-0000-4000-8000-000000000003",
      title: "Water dispenser not cooling at library",
      category: "Plumbing",
      location: "Main Library, Ground Floor",
      status: "Resolved",
      priority: "Low",
      department: "Plumbing and Water Supply",
      reportedAt: new Date(NOW.getTime() - 4 * 86_400_000).toISOString(),
      resolvedAt: new Date(NOW.getTime() - 3 * 86_400_000).toISOString(),
    },
    {
      id: "00000000-0000-4000-8000-000000000004",
      title: "Water leaking near library entrance again",
      category: "Plumbing",
      location: "Main Library Entrance",
      status: "In Progress",
      priority: "Medium",
      department: "Plumbing and Water Supply",
      reportedAt: new Date(NOW.getTime() - 2 * 86_400_000).toISOString(),
    },
    {
      id: "00000000-0000-4000-8000-000000000005",
      title: "Projector not working in AB1 204",
      category: "Classroom Equipment",
      location: "AB1 Block, Room 204",
      status: "Reported",
      priority: "Medium",
      reportedAt: new Date(NOW.getTime() - 30 * 3_600_000).toISOString(),
    },
  ];

  const insights = buildInsights(history, new Date(NOW.getTime() + 4 * 3_600_000));

  console.log(`${line}\n   DASHBOARD STATISTICS\n${line}`);
  field("Total", String(insights.totals.total));
  field("Open", String(insights.totals.open));
  field("In progress", String(insights.totals.inProgress));
  field("Resolved", String(insights.totals.resolved));
  field("High priority", String(insights.totals.highPriority));
  field("Awaiting assignment", String(insights.totals.awaitingAssignment));
  field("Duplicates linked", String(insights.totals.duplicatesLinked));
  field(
    "Avg resolution",
    insights.avgResolutionHours === null
      ? "n/a"
      : `${insights.avgResolutionHours} hours`,
  );

  console.log(`\n${line}\n   RECURRING ISSUE INSIGHTS\n${line}`);
  for (const hotspot of insights.hotspots) {
    console.log(
      `\n   ${hotspot.location}  -  ${hotspot.category}` +
        `\n     ${hotspot.count} reports, ${hotspot.unresolvedCount} open, trend ${hotspot.trend}` +
        `, recurrence score ${hotspot.recurrenceScore}/100`,
    );
    for (const reason of hotspot.reasons) {
      console.log(`       - ${reason.message}`);
    }
  }

  console.log(`\n${line}\n   WHAT THE DASHBOARD SAYS IN PLAIN LANGUAGE\n${line}\n`);
  for (const sentence of insights.narrative) {
    console.log(`   - ${sentence}`);
  }

  if (insights.agingAlerts.length > 0) {
    console.log(`\n${line}\n   ISSUES PAST THEIR TARGET RESPONSE TIME\n${line}\n`);
    for (const alert of insights.agingAlerts) {
      console.log(
        `   ${alert.priority.padEnd(9)} open ${alert.ageHours.toFixed(0)}h ` +
          `(target ${alert.slaHours}h)  "${alert.title}"`,
      );
    }
  }

  /* ------------------------------------------------------------------------
   * The honest part
   * --------------------------------------------------------------------- */

  header("CLOSING", "What this system does and does not claim");

  console.log(
    "   It does:\n" +
      "     - suggest a category, priority and department, each with reasons\n" +
      "     - show which existing reports may describe the same problem, and why\n" +
      "     - flag possible hazards for prompt human review\n" +
      "     - keep working with no AI key at all, on the rule engines\n" +
      "     - surface locations that keep producing the same problem\n\n" +
      "   It does not:\n" +
      "     - close, delete or merge anything on its own\n" +
      "     - downgrade or suppress a safety report\n" +
      "     - claim certainty: every suggestion carries a confidence and its evidence\n",
  );

  console.log(
    `   Measured accuracy on the labelled set: run "npm run ai:eval".\n` +
      `   Engine used for this run: ${secondAnalysis.meta.engine}` +
      (secondAnalysis.meta.degradations.length > 0
        ? `  (${secondAnalysis.meta.degradations.join(", ")})`
        : "") +
      `\n   Analysis time: ${secondAnalysis.meta.durationMs} ms\n`,
  );
}

main().catch((error) => {
  console.error("\nDemo scenario failed:", error);
  process.exitCode = 1;
});
