/**
 * Generate seeded demo data as SQL.
 *
 *     npx tsx scripts/seed-demo.ts > supabase/02_demo_seed.sql
 *
 * Writes INSERT statements for a small, realistic set of campus reports, with
 * the AI suggestion columns filled in by actually running the engines - so the
 * seeded data and the live behaviour cannot drift apart. If someone changes a
 * weight and regenerates, the seed updates to match.
 *
 * Two deliberate choices:
 *
 *   1. Every seeded row is marked as sample data in its description prefix and
 *      in `reporter_note`. PS 9 is explicit that simulated complaints must not
 *      be presented as real campus events, and a demo database that outlives
 *      the demo should not be mistakable for a real one.
 *
 *   2. Dates are emitted relative to `now()` in SQL rather than hardcoded, so
 *      the dashboard's "last 7 days" trends and aging alerts look sensible
 *      whenever the seed is run.
 */

import { analyzeIssueSync } from "@/lib/ai/analyze";
import { AI_MODULE_VERSION } from "@/lib/ai/config";
import type { ExistingIssue, IssueCategory, IssueStatus } from "@/types/ai";

interface SeedReport {
  key: string;
  title: string;
  description: string;
  location: string;
  /** Hours before now that this was reported. */
  hoursAgo: number;
  status: IssueStatus;
  /** Hours before now that it was resolved. Only for Resolved rows. */
  resolvedHoursAgo?: number;
  reporter: "student_a" | "student_b" | "student_c" | "student_d";
}

/**
 * The seed set. Composed so the dashboard has something to show on every
 * panel: a safety-critical issue, a duplicate pair, a recurring hotspot, an
 * aged issue past its target, resolved issues to average, and at least one
 * report in every category.
 */
const SEED_REPORTS: SeedReport[] = [
  // The PS 9 demo pair.
  {
    key: "leak_1",
    title: "Water dispenser leaking near main library",
    description:
      "the water cooler outside the main library entrance is leaking continuously. water is spreading on the floor and the floor has become slippery",
    location: "Main Library, Ground Floor Entrance",
    hoursAgo: 3,
    status: "Reported",
    reporter: "student_a",
  },
  {
    key: "leak_2",
    title: "Leaking water cooler at library entrance",
    description:
      "water is coming out of the drinking water unit near the library door, the floor is wet and someone could slip",
    location: "Main Library Entrance",
    hoursAgo: 2.8,
    status: "Reported",
    reporter: "student_b",
  },
  // Safety-critical, for the safety queue.
  {
    key: "wire",
    title: "Exposed wire near AB1 corridor socket",
    description:
      "there is an exposed wire hanging from the switch board in the corridor outside room 204. students touch it while passing",
    location: "AB1 Block, 2nd Floor, Corridor",
    hoursAgo: 1,
    status: "Reported",
    reporter: "student_d",
  },
  // Recurring hotspot: three reports at one place over time.
  {
    key: "ab1_projector_1",
    title: "Projector not working in AB1 204",
    description:
      "the projector in room 204 is not turning on. faculty could not take the class properly today",
    location: "AB1 Block, Room 204",
    hoursAgo: 240,
    status: "Resolved",
    resolvedHoursAgo: 216,
    reporter: "student_d",
  },
  {
    key: "ab1_projector_2",
    title: "Projector again not working in AB1 204",
    description:
      "projector in room 204 stopped working again, this is the third time this month",
    location: "AB1 Block, Room 204",
    hoursAgo: 96,
    status: "Resolved",
    resolvedHoursAgo: 72,
    reporter: "student_a",
  },
  {
    key: "ab1_projector_3",
    title: "Projector in AB1 204 showing no signal",
    description:
      "the hdmi cable of the projector is loose and shows no signal, class is going on right now",
    location: "AB1 Block, Room 204",
    hoursAgo: 20,
    status: "In Progress",
    reporter: "student_b",
  },
  // Aged issue, to populate the aging-alert panel.
  {
    key: "washroom",
    title: "Washroom not cleaned in AB3",
    description:
      "the washroom on the third floor has not been cleaned for two days. there is a foul smell and the floor is dirty",
    location: "AB3 Block, 3rd Floor Washroom",
    hoursAgo: 120,
    status: "Assigned",
    reporter: "student_c",
  },
  // One of each remaining category.
  {
    key: "wifi",
    title: "Wifi not working in library second floor",
    description:
      "the wifi is not connecting on the second floor of the library. many students are unable to access online journals for their submission",
    location: "Main Library, 2nd Floor",
    hoursAgo: 8,
    status: "Assigned",
    reporter: "student_b",
  },
  {
    key: "railing",
    title: "Staircase railing broken in AB2",
    description:
      "the handrail on the staircase between first and second floor is broken and loose. someone can fall while coming down in the crowd",
    location: "AB2 Block, Staircase",
    hoursAgo: 30,
    status: "In Progress",
    reporter: "student_a",
  },
  {
    key: "fan",
    title: "Fan not working in classroom",
    description:
      "ceiling fan in class room is not working since last week. room becomes very hot during afternoon classes",
    location: "AB3 Block, Room 102",
    hoursAgo: 48,
    status: "Resolved",
    resolvedHoursAgo: 12,
    reporter: "student_c",
  },
  {
    key: "dustbin",
    title: "Dustbin overflowing near canteen",
    description:
      "the garbage bin outside the main canteen is overflowing and waste is scattered around. flies everywhere",
    location: "Main Canteen",
    hoursAgo: 14,
    status: "Reported",
    reporter: "student_c",
  },
];

const SAMPLE_PREFIX = "[SAMPLE DATA] ";

/** Escape a string for a single-quoted SQL literal. */
function sql(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

function sqlOrNull(value: string | null | undefined): string {
  return value === null || value === undefined ? "null" : sql(value);
}

/** An interval expression relative to now(), so the seed ages gracefully. */
function ago(hours: number): string {
  return `now() - interval '${hours} hours'`;
}

/** Deterministic UUID per seed key, so re-running the seed is idempotent. */
function uuidFor(index: number): string {
  const suffix = String(index + 1).padStart(12, "0");
  return `0000a1f0-0000-4000-8000-${suffix}`;
}

const PROFILE_IDS: Record<SeedReport["reporter"], string> = {
  student_a: "0000b0f0-0000-4000-8000-000000000001",
  student_b: "0000b0f0-0000-4000-8000-000000000002",
  student_c: "0000b0f0-0000-4000-8000-000000000003",
  student_d: "0000b0f0-0000-4000-8000-000000000004",
};

const ADMIN_ID = "0000b0f0-0000-4000-8000-0000000000a1";
const AUTHORITY_PLUMBING_ID = "0000b0f0-0000-4000-8000-0000000000c1";
const AUTHORITY_ELECTRICAL_ID = "0000b0f0-0000-4000-8000-0000000000c2";

const out: string[] = [];

out.push(`-- ============================================================================
-- CampusFix - demo seed data
--
-- GENERATED FILE. Do not edit by hand.
-- Requires 01_ai_schema_additions.sql and 03_reference_rls.sql (verification columns).
--   Regenerate: npx tsx scripts/seed-demo.ts > supabase/02_demo_seed.sql
--
-- The ai_* columns below were produced by actually running the AI module
-- (version ${AI_MODULE_VERSION}) over these reports, so the seeded suggestions match what
-- the live engines produce. Regenerate after changing any weight or lexicon.
--
-- EVERY ROW IS SAMPLE DATA, written to exercise the dashboard. None of it is a
-- real complaint from any campus, and each description is prefixed
-- "${SAMPLE_PREFIX.trim()}" so it cannot be mistaken for one.
--
-- Timestamps are relative to now(), so trends and aging alerts look sensible
-- whenever this runs.
-- ============================================================================

begin;

-- Demo accounts. Insert into profiles only; auth.users is managed by Supabase
-- Auth, so create the matching sign-ins through the dashboard or the admin API
-- if you want to log in as these users.
insert into public.profiles (id, full_name, role, department)
values
  (${sql(PROFILE_IDS.student_a)}, 'Sample Student A', 'student', null),
  (${sql(PROFILE_IDS.student_b)}, 'Sample Student B', 'student', null),
  (${sql(PROFILE_IDS.student_c)}, 'Sample Student C', 'student', null),
  (${sql(PROFILE_IDS.student_d)}, 'Sample Student D', 'student', null),
  (${sql(ADMIN_ID)}, 'Sample Admin', 'admin', null),
  (${sql(AUTHORITY_PLUMBING_ID)}, 'Sample Plumbing Authority', 'authority', 'Plumbing and Water Supply'),
  (${sql(AUTHORITY_ELECTRICAL_ID)}, 'Sample Electrical Authority', 'authority', 'Electrical Maintenance')
on conflict (id) do nothing;
`);

// Analyse each report against the ones already "in the database", exactly as
// the live flow does, so duplicate relationships come out right.
const stored: ExistingIssue[] = [];
const analysed: Array<{
  report: SeedReport;
  id: string;
  category: IssueCategory;
  priority: string;
  department: string;
  explanation: string;
  confidence: number;
  score: number;
  safety: boolean;
  scores: { severity: number; safety: number; urgency: number; frequency: number };
  spam: { suspicion: string; score: number };
  duplicates: Array<{ targetId: string; score: number; verdict: string; signals: string }>;
}> = [];

// Oldest first, so an older report can be the parent of a newer duplicate.
const ordered = [...SEED_REPORTS].sort((a, b) => b.hoursAgo - a.hoursAgo);

ordered.forEach((report, index) => {
  const id = uuidFor(index);
  const reportedAt = new Date(Date.now() - report.hoursAgo * 3_600_000).toISOString();

  const analysis = analyzeIssueSync(
    {
      id,
      title: report.title,
      description: report.description,
      location: report.location,
      reportedAt,
      reporterId: PROFILE_IDS[report.reporter],
    },
    { existingIssues: stored, now: new Date() },
  );

  analysed.push({
    report,
    id,
    category: analysis.category.category,
    priority: analysis.priority.priority,
    department: analysis.department.department,
    confidence: analysis.category.confidence,
    score: analysis.priority.score,
    safety: analysis.priority.requiresHumanReview,
    scores: {
      severity: analysis.scores.severity.score,
      safety: analysis.scores.safetyRisk.score,
      urgency: analysis.scores.urgency.score,
      frequency: analysis.scores.frequency.score,
    },
    spam: { suspicion: analysis.spam.suspicion, score: analysis.spam.score },
    explanation: JSON.stringify({
      category: {
        reasons: analysis.category.reasons,
        alternatives: analysis.category.alternatives,
      },
      priority: {
        factors: analysis.priority.factors,
        reasons: analysis.priority.reasons,
        safetyFloorApplied: analysis.priority.safetyFloorApplied ?? null,
      },
      department: { reasons: analysis.department.reasons },
      scores: analysis.scores,
      frequency: analysis.frequency,
      spam: analysis.spam,
      summary: analysis.summary,
    }),
    duplicates: analysis.duplicates.matches
      .filter((m) => m.verdict !== "weak_match")
      .map((m) => ({
        targetId: m.issueId,
        score: m.score,
        verdict: m.verdict,
        signals: JSON.stringify({ signals: m.signals, reasons: m.reasons, sharedTerms: m.sharedTerms }),
      })),
  });

  stored.push({
    id,
    title: report.title,
    description: report.description,
    location: report.location,
    category: analysis.category.category,
    status: report.status,
    priority: analysis.priority.priority,
    reportedAt,
    reporterId: PROFILE_IDS[report.reporter],
  });
});

out.push("\n-- Issues ---------------------------------------------------------------------\n");

for (const row of analysed) {
  const r = row.report;
  const resolvedAt =
    r.status === "Resolved" && r.resolvedHoursAgo !== undefined
      ? ago(r.resolvedHoursAgo)
      : "null";
  // Only assign a department once the issue has left the Reported state, so
  // the "awaiting assignment" counter has something in it.
  const department = r.status === "Reported" ? "null" : sql(row.department);

  out.push(`insert into public.issues (
  id, title, description, location, category, priority, status,
  reporter_id, department, reported_at, resolved_at,
  ai_suggested_category, ai_category_confidence,
  ai_suggested_priority, ai_priority_score,
  ai_suggested_department, ai_engine, ai_module_version, ai_analyzed_at,
  ai_severity_score, ai_safety_score, ai_urgency_score, ai_frequency_score,
  ai_spam_suspicion, ai_spam_score,
  ai_explanation, requires_safety_review,
  verification_status, verified_by, verified_at, resolution_note
) values (
  ${sql(row.id)},
  ${sql(r.title)},
  ${sql(SAMPLE_PREFIX + r.description)},
  ${sql(r.location)},
  ${sql(row.category)},
  ${sql(row.priority)},
  ${sql(r.status)},
  ${sql(PROFILE_IDS[r.reporter])},
  ${department},
  ${ago(r.hoursAgo)},
  ${resolvedAt},
  ${sql(row.category)},
  ${row.confidence},
  ${sql(row.priority)},
  ${row.score},
  ${sql(row.department)},
  'rules',
  ${sql(AI_MODULE_VERSION)},
  ${ago(r.hoursAgo)},
  ${row.scores.severity},
  ${row.scores.safety},
  ${row.scores.urgency},
  ${row.scores.frequency},
  ${sql(row.spam.suspicion)},
  ${row.spam.score},
  ${sql(row.explanation)}::jsonb,
  ${row.safety},
  ${sql(r.status === "Reported" ? "Pending Review" : "Approved")},
  ${r.status === "Reported" ? "null" : sql(ADMIN_ID)},
  ${r.status === "Reported" ? "null" : ago(Math.max(0, r.hoursAgo - 0.5))},
  ${r.status === "Resolved" ? sql("[SAMPLE DATA] Simulated repair completed and verified.") : "null"}
)
on conflict (id) do nothing;
`);
}

out.push("\n-- Duplicate suggestions, all pending human review ---------------------------\n");

let relationshipIndex = 0;
for (const row of analysed) {
  for (const dup of row.duplicates) {
    const relId = `0000c2f0-0000-4000-8000-${String(++relationshipIndex).padStart(12, "0")}`;
    out.push(`insert into public.issue_relationships (
  id, issue_id, related_issue_id, similarity_score, verdict, signals,
  review_status, do_not_auto_merge, detected_by
) values (
  ${sql(relId)},
  ${sql(row.id)},
  ${sql(dup.targetId)},
  ${dup.score},
  ${sql(dup.verdict)},
  ${sql(dup.signals)}::jsonb,
  'pending',
  ${row.safety},
  'rules'
)
on conflict (issue_id, related_issue_id) do nothing;
`);
  }
}

out.push("\n-- Status history, so the resolution timeline is not empty -------------------\n");

for (const row of analysed) {
  const r = row.report;
  out.push(`insert into public.issue_updates (issue_id, previous_status, new_status, actor_id, comment, created_at)
values (
  ${sql(row.id)},
  null,
  'Reported',
  ${sql(PROFILE_IDS[r.reporter])},
  'Report submitted.',
  ${ago(r.hoursAgo)}
)
on conflict do nothing;
`);

  if (r.status !== "Reported") {
    out.push(`insert into public.issue_updates (issue_id, previous_status, new_status, actor_id, comment, created_at)
values (
  ${sql(row.id)},
  'Reported',
  ${sql(r.status === "Resolved" ? "In Progress" : r.status)},
  ${sqlOrNull(null)},
  ${sql(`Assigned to ${row.department}.`)},
  ${ago(Math.max(0, r.hoursAgo - 1))}
)
on conflict do nothing;
`);
  }

  if (r.status === "Resolved" && r.resolvedHoursAgo !== undefined) {
    out.push(`insert into public.issue_updates (issue_id, previous_status, new_status, actor_id, comment, created_at)
values (
  ${sql(row.id)},
  'In Progress',
  'Resolved',
  null,
  '[SAMPLE DATA] Simulated repair completed and verified.',
  ${ago(r.resolvedHoursAgo)}
)
on conflict do nothing;
`);
  }
}

out.push(`
commit;

-- Sanity checks after running this file:
--   select status, count(*) from public.issues group by status;
--   select * from public.duplicate_review_queue;
--   select title from public.issues where requires_safety_review;
`);

console.log(out.join("\n"));
