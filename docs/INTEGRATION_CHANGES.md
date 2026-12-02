# CampusFix — Integration Changes Required

**From:** Member 4 (AI Intelligence & Testing)
**To:** Member 1 (Student Portal), Member 2 (Admin + Authority Dashboards), Member 3 (Backend, Database & Security)
**Module version:** 1.1.0

---

## Read this first

The AI module is finished, tested and self-contained. It does **not** import
anything from your code, so nothing you have written is broken right now.

But the intelligent features only become visible to a judge once your three
modules call into it. This file lists every change needed, with the exact code,
grouped by owner and ordered by priority.

**Nothing here changes your existing field names or response formats.** Every
change is additive.

| Priority | Meaning |
|---|---|
| **P0** | Without this the AI features do not appear in the demo at all |
| **P1** | Needed for the PS 9 demo scenario to run end to end |
| **P2** | Polish that noticeably improves the pitch |

### What changed in v1.1 (final team split: three dashboards)

The final split gives Member 2 **both** the admin and authority dashboards and
adds a department-scoped **authority** role. The module changed to match:

| Change | Why it matters to you |
|---|---|
| Roles are now `student` / `admin` / `authority` (`faculty` removed) | Member 3: update `UserRole` mapping in B2; Member 2: authority dashboard |
| Four named scores on every analysis: `severity`, `safetyRisk`, `urgency`, `frequency` | Member 2: show them beside the priority (see A1b) |
| `analysis.frequency` - how often this problem was filed here | Member 2: "reported 4 times in 60 days" badge |
| `analysis.spam` - advisory suspicion flag with reasons | Member 2: admin queue badge (see A7). **Never auto-reject** |
| `reporterId` accepted on input and on existing issues | Member 3: pass it, or the repeat-submission signal is blind |
| `/api/ai/insights` is **admin-only** (authorities get 403) | Member 2: do not call it from the authority dashboard |
| `src/lib/workflow/rules.ts` - who can do what, as tested code | Member 3: enforce these; Member 2: use it to hide buttons |
| `supabase/03_reference_rls.sql` - reference RLS and workflow trigger | Member 3: adapt, **not yet run against a database** |

**The one rule to keep in your head:** the AI only ever *suggests*. The admin
verifies and assigns; the authority works the complaint. There is no code path
where AI output sets `verification_status`, `department`, or `status`.

#### Workflow in one picture

```
Student submits ──> verification: Pending Review, status: Reported
                         │   (AI attaches suggestions + scores + spam flag)
Admin reviews ──────> Approved | Rejected* | Clarification Requested*     (* note required)
                         │   Approved only
Admin assigns ──────> department set, status: Assigned
                         │
Authority works ────> Assigned -> In Progress -> Resolved**               (** note required)
```

Every arrow above is asserted in `tests/workflow.test.ts` (81 tests).

#### Three things that are easy to get wrong

1. **An authority's department must come from the server-side profile**, never
   from the request. Pass it into `AuthContext.department` in B2 from the
   `profiles` row. If it ever comes from the request body, an authority can
   widen its access by editing a request.
2. **A complaint you may not view must look exactly like one that does not
   exist** (404, not 403). Otherwise the API confirms that other people's
   complaints are there. `tests/workflow.test.ts` checks this.
3. **Authorities must not see unapproved complaints**, even when the AI has
   already suggested their department. Suggestion is not assignment.

### Effort summary

| Owner | P0 | P1 | P2 | Rough time |
|---|---|---|---|---|
| Member 3 (Backend) | 4 | 3 | 1 | ~120 min |
| Member 1 (Student Portal) | 1 | 1 | 2 | ~45 min |
| Member 2 (Admin + Authority) | 2 | 5 | 2 | ~150 min |

### Where my files go

Copy these into the `campusfix` repo, preserving paths. They are already laid
out to match the agreed `src/` structure.

```
src/types/ai.ts                 shared contract — everyone imports this
src/lib/ai/                     the engines (do not edit; tune config.ts only)
src/lib/similarity/             text/location/asset similarity
src/app/api/ai/*/route.ts       6 endpoints
supabase/01_ai_schema_additions.sql   run in the Supabase SQL editor
supabase/02_demo_seed.sql             optional demo data
tests/, scripts/, docs/
```

---

## Member 3 — Backend, Database & Integration

### B1. Run the AI schema additions — **P0**

Run `supabase/01_ai_schema_additions.sql` in the Supabase SQL editor, **after**
your base schema exists. It is idempotent (`add column if not exists`
throughout), so re-running it is safe.

It adds:

- `ai_*` columns on `issues` — the suggestion, kept **separate** from your
  authoritative `category` / `priority` / `department` columns
- `requires_safety_review`, `safety_reviewed_by`, `safety_reviewed_at`
- the `issue_relationships` table (PS 9 section 8.4 — duplicate pairs)
- indexes, RLS policies, a `duplicate_review_queue` view
- a trigger that blocks clearing a safety flag without a named human reviewer

**Two column names I had to assume.** If your base schema used different ones,
change them in the SQL and tell me:

| I assumed | Used in |
|---|---|
| `issues.reporter_id` | RLS policy `reporter_read_own_relationships` |
| `profiles.role` with values `student` / `admin` / `authority`, plus `profiles.department` for authorities | `is_admin()` function, authority scoping |

**Why the AI columns are separate from yours:** so the dashboard can show "AI
suggested Plumbing, admin chose Infrastructure". If the AI wrote directly into
`category`, that override would be invisible and the audit trail PS 9 asks for
would be lost.

**Acceptance:** `select * from public.duplicate_review_queue;` returns without
error.

---

### B2. Wire real authentication into the AI routes — **P0**

My routes currently treat every caller as anonymous, which means they return
**401** whenever `AI_REQUIRE_AUTH` is on. This is the one change that genuinely
blocks the feature.

I deliberately did not import your Supabase helper, so that my module stayed
buildable while you were still writing the schema. Instead the routes call an
injected resolver. Replace the default with yours.

Create `src/lib/ai-auth-bootstrap.ts`:

```ts
/**
 * Connects the AI module's auth seam to Supabase.
 * Imported once from the root layout so it runs on every server request.
 */
import { setAuthResolver } from "@/lib/ai";
import { createClient } from "@/lib/supabase/server"; // <- your helper

setAuthResolver(async () => {
  const supabase = await createClient();

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { userId: null, role: null, authenticated: false };

  const { data: profile } = await supabase
    .from("profiles")
    .select("role, department")
    .eq("id", user.id)
    .single();

  return {
    userId: user.id,
    role: (profile?.role ?? "student") as "student" | "admin" | "authority",
    // Authorities only. Read from the profile row, NEVER from the request.
    department: profile?.department ?? null,
    authenticated: true,
  };
});
```

Then add one line to `src/app/layout.tsx`:

```ts
import "@/lib/ai-auth-bootstrap";
```

Notes:

- My `resolveAuth` wraps your resolver in try/catch. If Supabase is
  unreachable the caller is treated as anonymous rather than the request
  500-ing — there is a test for this.
- Role matters in one place in the AI routes: `/api/ai/insights` is
  **admin only**, because campus-wide analytics cover complaints an authority
  may not see. Every other AI route accepts any signed-in role.
- For local development you can set `AI_REQUIRE_AUTH=0` instead. **Do not ship
  that to Vercel.**

**Acceptance:** `POST /api/ai/categorize` returns 200 when signed in, 401 when
signed out.

---

### B7. Verification, assignment and authority access — **P0**

The final split puts these on Member 3. Everything below has a tested
specification in `src/lib/workflow/rules.ts` and a reference database draft in
`supabase/03_reference_rls.sql` (**not yet run against Postgres** — try it on a
scratch Supabase project first).

| Endpoint | Who | Rule (from `rules.ts`) |
|---|---|---|
| `POST /api/issues/[id]/verify` | admin | from Pending Review or Clarification Requested; note **required** for Reject / Clarify |
| `POST /api/issues/[id]/assign` | admin | only if Approved; only while Reported or Assigned; sets status to Assigned |
| `PATCH /api/issues/[id]/status` | authority | only own department; Assigned→In Progress→Resolved; note **required** to resolve |
| `GET /api/issues` | all | student: own; admin: all; authority: approved + own department |

Call `canVerify`, `canAssign`, `canUpdateStatus`, `canViewComplaint` from
`@/lib/workflow/rules` inside each route, and keep the RLS policies as the
second lock. Return **404** (not 403) for a complaint the caller may not view.

Store the authority's department on `profiles.department`, and read it
server-side. It must never come from the request.

### B8. Store the new AI fields — **P1**

In B4's insert, also write:

```ts
ai_severity_score: analysis.scores.severity.score,
ai_safety_score: analysis.scores.safetyRisk.score,
ai_urgency_score: analysis.scores.urgency.score,
ai_frequency_score: analysis.scores.frequency.score,
ai_spam_suspicion: analysis.spam.suspicion,
ai_spam_score: analysis.spam.score,
// and add scores / frequency / spam to the ai_explanation object
```

Pass `reporterId: user.id` in the input and map `reporter_id` →
`reporterId` on the existing issues you fetch; without it the
repeat-submission and burst spam signals cannot fire.

### B3. Add the environment variables — **P0**

In `.env.local` and in the Vercel project settings:

```bash
# Server-side only. NEVER prefix an AI key with NEXT_PUBLIC_ —
# that ships it to every visitor's browser.
GEMINI_API_KEY=your_key_here
GEMINI_MODEL=gemini-2.0-flash

# Optional
AI_DISABLE_LLM=0     # 1 forces rules-only mode (useful for a safe demo)
AI_REQUIRE_AUTH=1    # 0 only for local dev
```

**If you never set `GEMINI_API_KEY`, everything still works** on the rule
engines at measured 92.9% categorization accuracy and 100% safety recall. The
key improves paraphrase handling; it is not required for the demo. See
`npm run ai:eval`.

**Acceptance:** `GET /api/ai/health` reports `"mode": "hybrid"` with a key, or
`"rules-only"` without one.

---

### B4. Call the AI on issue creation and store the result — **P1**

In your `POST /api/issues` route, after validating the input and **before**
inserting:

```ts
import { analyzeIssue } from "@/lib/ai";

// Fetch open issues as duplicate candidates. Resolved ones are filtered out
// inside the module, but excluding them here keeps the payload small.
const { data: openIssues } = await supabase
  .from("issues")
  .select("id, title, description, location, category, status, priority, reported_at, duplicate_of")
  .neq("status", "Resolved")
  .order("reported_at", { ascending: false })
  .limit(200);

const analysis = await analyzeIssue(
  {
    title: input.title,
    description: input.description,
    location: input.location,
    category: input.category ?? null,
    hasImage: Boolean(input.imagePath),
    reportedAt: new Date().toISOString(),
  },
  {
    existingIssues: (openIssues ?? []).map((r) => ({
      id: r.id,
      title: r.title,
      description: r.description,
      location: r.location,
      category: r.category,
      status: r.status,
      priority: r.priority,
      reportedAt: r.reported_at,      // note: snake_case -> camelCase
      duplicateOf: r.duplicate_of,
    })),
  },
);
```

Then insert, with the AI values in the `ai_*` columns:

```ts
const { data: issue } = await supabase
  .from("issues")
  .insert({
    title: input.title,
    description: input.description,
    location: input.location,
    // Authoritative values. Use the student's pick if they made one,
    // otherwise accept the suggestion as a starting point — an admin can change it.
    category: input.category ?? analysis.category.category,
    priority: analysis.priority.priority,
    status: "Reported",
    reporter_id: user.id,

    // Advisory columns — what the AI thought, preserved for the audit trail.
    ai_suggested_category: analysis.category.category,
    ai_category_confidence: analysis.category.confidence,
    ai_suggested_priority: analysis.priority.priority,
    ai_priority_score: analysis.priority.score,
    ai_suggested_department: analysis.department.department,
    ai_engine: analysis.meta.engine,
    ai_module_version: analysis.meta.version,
    ai_analyzed_at: new Date().toISOString(),
    ai_explanation: {
      category: { reasons: analysis.category.reasons, alternatives: analysis.category.alternatives },
      priority: { factors: analysis.priority.factors, reasons: analysis.priority.reasons },
      department: { reasons: analysis.department.reasons },
      summary: analysis.summary,
    },
    requires_safety_review: analysis.priority.requiresHumanReview,
  })
  .select()
  .single();
```

Finally persist the duplicate suggestions:

```ts
const suggestions = analysis.duplicates.matches
  .filter((m) => m.verdict !== "weak_match")
  .map((m) => ({
    issue_id: issue.id,
    related_issue_id: m.issueId,
    similarity_score: m.score,
    verdict: m.verdict,
    signals: { signals: m.signals, reasons: m.reasons, sharedTerms: m.sharedTerms },
    review_status: "pending",          // never 'confirmed' — a human decides
    do_not_auto_merge: m.doNotAutoMerge,
    detected_by: analysis.duplicates.engine,
  }));

if (suggestions.length > 0) {
  await supabase.from("issue_relationships").insert(suggestions);
}
```

**Important:** do **not** set `duplicate_of` here. PS 9 requires an
administrator to confirm a link; writing `duplicate_of` at creation would make
the AI the decision-maker. Set it in B5 instead.

**Wrap the whole AI block in try/catch.** If the analysis throws for any
reason, insert the issue without the `ai_*` columns. A failed suggestion must
never stop a student filing a report.

**Acceptance:** submitting a report twice produces a row in
`issue_relationships` with `review_status = 'pending'`.

---

### B5. Add the duplicate-confirmation endpoint — **P1**

Member 2's review UI needs somewhere to send the decision. This endpoint is
yours because it writes to the database.

`src/app/api/issues/[id]/duplicate/route.ts`:

```ts
export async function POST(request: Request, { params }: { params: { id: string } }) {
  const { relationshipId, decision, note } = await request.json();
  // decision: 'confirmed' | 'rejected'

  const supabase = await createClient();

  // Admin only. The AI may suggest; only staff may link.
  const { data: profile } = await supabase
    .from("profiles").select("role").eq("id", user.id).single();
  if (profile?.role !== "admin") {
    return Response.json({ error: "forbidden" }, { status: 403 });
  }

  const { data: rel } = await supabase
    .from("issue_relationships").select("*").eq("id", relationshipId).single();

  await supabase.from("issue_relationships").update({
    review_status: decision,
    reviewed_by: user.id,
    reviewed_at: new Date().toISOString(),
    review_note: note ?? null,
  }).eq("id", relationshipId);

  if (decision === "confirmed") {
    // Link the newer report to the main issue. It keeps its row, its reporter
    // and its history — it is linked, not discarded.
    await supabase.from("issues")
      .update({ duplicate_of: rel.related_issue_id })
      .eq("id", rel.issue_id);

    await supabase.from("issue_updates").insert({
      issue_id: rel.issue_id,
      previous_status: "Reported",
      new_status: "Reported",
      actor_id: user.id,
      comment: `Linked as a duplicate of issue ${rel.related_issue_id}.`,
    });
  }

  return Response.json({ ok: true });
}
```

**Acceptance:** confirming a duplicate sets `issues.duplicate_of` and leaves
both rows present.

---

### B6. Guard the safety flag in your update route — **P2**

In `PATCH /api/issues/[id]`, refuse to clear `requires_safety_review` without a
reviewer:

```ts
if (body.requires_safety_review === false) {
  patch.safety_reviewed_by = user.id;
  patch.safety_reviewed_at = new Date().toISOString();
}
```

The database trigger already enforces this, so skipping it gives a 500 instead
of a clean 400 — that is the only difference.

---

## Member 1 — Student Portal

### S1. Show live AI suggestions on the reporting form — **P0**

This is the most visible AI feature in the whole app: the student types, and
the category and priority appear.

Call `/api/ai/categorize` (not `/api/ai/analyze` — categorize needs no
candidate list, so you are not shipping open issues on every keystroke).

```tsx
import { useEffect, useState } from "react";
import type { CategorySuggestion, PrioritySuggestion, DepartmentSuggestion } from "@/types/ai";

function useAiSuggestion(title: string, description: string, location: string) {
  const [suggestion, setSuggestion] = useState<{
    category: CategorySuggestion;
    priority: PrioritySuggestion;
    department: DepartmentSuggestion;
  } | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    // Only ask once there is something to classify.
    if (title.trim().length < 5 || description.trim().length < 15) {
      setSuggestion(null);
      return;
    }

    // Debounce: 600ms after typing stops. Without this you will burn the
    // shared API key and hit my rate limit (30 requests/minute per user).
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const response = await fetch("/api/ai/categorize", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ issue: { title, description, location } }),
        });
        if (response.ok) setSuggestion(await response.json());
      } catch {
        // Silent: suggestions are a convenience, never a blocker.
      } finally {
        setLoading(false);
      }
    }, 600);

    return () => clearTimeout(timer);
  }, [title, description, location]);

  return { suggestion, loading };
}
```

Rendering rules that matter for the pitch:

```tsx
{suggestion && (
  <div className="rounded-lg border bg-muted/40 p-4">
    <p className="text-sm font-medium">Suggested category</p>

    {/* Pre-select, but let the student override. Never lock the field. */}
    <Select value={category} onValueChange={setCategory}>
      {/* ... */}
    </Select>

    {/* Below ~0.55 confidence, ask rather than assert. */}
    {suggestion.category.confidence < 0.55 ? (
      <p className="text-xs text-amber-600">
        We are not sure about this one — please pick the category yourself.
      </p>
    ) : (
      <p className="text-xs text-muted-foreground">
        {suggestion.category.reasons[0]?.message}
      </p>
    )}

    {/* Say plainly when the model was unavailable. Honesty scores points. */}
    {suggestion.meta.engine === "llm-unavailable" && (
      <p className="text-xs text-muted-foreground">
        Matched using campus keyword rules.
      </p>
    )}
  </div>
)}
```

**Do not** make submission wait on the suggestion, and do not disable the
submit button while it loads.

**Acceptance:** typing "water cooler leaking near library" shows **Plumbing**
within a second.

---

### S2. Warn about a possible duplicate before submitting — **P1**

When the student has filled the form, check `/api/ai/duplicates` and offer the
existing report instead of a second one.

```tsx
{duplicate && duplicate.verdict === "likely_duplicate" && (
  <div className="rounded-lg border border-amber-300 bg-amber-50 p-4">
    <p className="font-medium">Someone may have already reported this</p>
    <p className="text-sm">{duplicate.title}</p>
    <p className="text-xs text-muted-foreground">
      {duplicate.reasons[0]?.message}
    </p>
    <div className="mt-3 flex gap-2">
      <Button variant="outline" onClick={() => router.push(`/issues/${duplicate.issueId}`)}>
        View that report
      </Button>
      {/* This button must exist. The student may be reporting something
          genuinely different, and we never block a report. */}
      <Button onClick={submitAnyway}>Report anyway</Button>
    </div>
  </div>
)}
```

You will need the open-issue list for this. Ask Member 3 for
`GET /api/issues?status=open&limit=200`, or call `/api/ai/analyze` server-side
in a server action, which avoids shipping other students' reports to the
browser — **preferred**.

**Acceptance:** submitting the leaking-cooler report twice shows the warning the
second time.

---

### S3. Show status and safety context on "My Reports" — **P2**

On the issue detail page, read from the stored columns (no AI call needed):

```tsx
{issue.requires_safety_review && (
  <Badge variant="destructive">Flagged for urgent review</Badge>
)}

{issue.duplicate_of && (
  <p className="text-sm">
    This was linked to an earlier report of the same problem.
    <Link href={`/issues/${issue.duplicate_of}`}>View the main report</Link>
  </p>
)}
```

### S4. Add a "still a problem" confirm button — **P2**

A one-tap confirm feeds the `corroboration` priority factor, so an issue
several students confirm genuinely rises up the queue. Needs a
`issue_confirmations` table from Member 3, then pass the count as
`confirmations` in the AI call.

---

## Member 2 — Admin & Authority Dashboards

### A1. Show the explainable priority breakdown — **P0**

This is the single most demo-worthy screen in the project, and it needs no API
call — the breakdown is already in `issue.ai_explanation`.

```tsx
import type { PriorityFactor } from "@/types/ai";

function PriorityExplanation({ explanation }: { explanation: any }) {
  const factors: PriorityFactor[] = explanation?.priority?.factors ?? [];

  return (
    <div className="space-y-3">
      <div className="flex items-baseline justify-between">
        <h4 className="font-medium">Why this priority?</h4>
        <span className="text-sm text-muted-foreground">
          score {explanation.priority.factors.reduce(
            (s: number, f: PriorityFactor) => s + f.contribution, 0).toFixed(1)}/100
        </span>
      </div>

      {/* Factors arrive pre-sorted by contribution, biggest driver first. */}
      {factors.map((factor) => (
        <div key={factor.key}>
          <div className="flex justify-between text-sm">
            <span>{factor.label}</span>
            <span className="tabular-nums text-muted-foreground">
              {factor.value.toFixed(2)} x {factor.weight.toFixed(2)} = {factor.contribution.toFixed(1)}
            </span>
          </div>
          <div className="h-1.5 rounded bg-muted">
            <div
              className="h-full rounded bg-primary"
              style={{ width: `${Math.min(100, factor.contribution * 3)}%` }}
            />
          </div>
          {factor.reasons.map((reason) => (
            <p key={reason.code} className="mt-1 text-xs text-muted-foreground">
              {reason.message}
            </p>
          ))}
        </div>
      ))}
    </div>
  );
}
```

The six factors are exactly the ones PS 9 section 5.D names, plus crowd
corroboration. Saying that out loud during the demo is worth doing.

**Acceptance:** opening a report shows six factors with numbers that sum to the
score.

---

### A1b. Show the four headline scores — **P1**

`issue.ai_explanation.scores` already holds them (or read the `ai_*_score`
columns). They explain the priority; they do not replace it.

```tsx
const { severity, safetyRisk, urgency, frequency } = issue.ai_explanation.scores;

<dl className="grid grid-cols-4 gap-2 text-center">
  {[["Severity", severity], ["Safety", safetyRisk], ["Urgency", urgency], ["Frequency", frequency]].map(
    ([label, s]: any) => (
      <div key={label} title={s.reasons.map((r: any) => r.message).join(" ")}>
        <dt className="text-xs text-muted-foreground">{label}</dt>
        <dd className="text-lg font-semibold tabular-nums">{Math.round(s.score)}</dd>
      </div>
    ),
  )}
</dl>
```

Frequency also has a drill-down: `analysis.frequency.relatedIssueIds` are the
earlier complaints about the same problem at the same place.

### A7. Show the spam-suspicion flag — **P1**

```tsx
{issue.ai_spam_suspicion && ["elevated", "high"].includes(issue.ai_spam_suspicion) && (
  <div className="rounded border border-amber-300 bg-amber-50 p-3 text-sm">
    <p className="font-medium">Possible spam — please read before deciding</p>
    <ul className="list-disc pl-5">
      {issue.ai_explanation.spam.flags.map((f: any) => <li key={f.code}>{f.message}</li>)}
    </ul>
    <p className="text-xs text-muted-foreground">{issue.ai_explanation.spam.note}</p>
  </div>
)}
```

Rules: it is a **badge on a row the admin still sees**, never a filter that
hides it, and never an auto-reject. A hazard report is capped at "low" so a
flag can never bury it.

### A8. Build the authority dashboard — **P0**

Read `issues` through the normal client; RLS (Member 3, B7) returns only
approved complaints for the signed-in authority's department. Do not filter by
department in the browser as a security measure — it is only for display.

- Filters: priority, status, location, date. The list is already scoped.
- Status buttons: show **only** the next legal step. Use
  `STATUS_TRANSITIONS` and `canUpdateStatus` from `@/lib/workflow/rules` to
  decide which button to render.
- "Resolve" opens a note field; the note is **required**.
- Do **not** render a department selector. An authority cannot change it.
- Do not call `/api/ai/insights` (admin only, returns 403).

### A2. Build the duplicate review screen — **P1**

Read `public.duplicate_review_queue` (the view in my SQL — it joins both issues
for you) and post decisions to Member 3's B5 endpoint.

```tsx
{queue.map((row) => (
  <div key={row.relationship_id} className="rounded-lg border p-4">
    <div className="flex items-center justify-between">
      <Badge>{(row.similarity_score * 100).toFixed(0)}% similar</Badge>
      <Badge variant={row.verdict === "likely_duplicate" ? "default" : "secondary"}>
        {row.verdict.replace(/_/g, " ")}
      </Badge>
    </div>

    <div className="mt-3 grid grid-cols-2 gap-4">
      <div>
        <p className="text-xs text-muted-foreground">New report</p>
        <p className="font-medium">{row.new_issue_title}</p>
        <p className="text-sm">{row.new_issue_location}</p>
      </div>
      <div>
        <p className="text-xs text-muted-foreground">Possible main issue</p>
        <p className="font-medium">{row.main_issue_title}</p>
        <p className="text-sm">{row.main_issue_location}</p>
      </div>
    </div>

    {/* The signal bars are what make this convincing rather than magic. */}
    <div className="mt-3 space-y-1">
      {Object.entries(row.signals.signals).map(([name, value]) => (
        <div key={name} className="flex items-center gap-2 text-xs">
          <span className="w-44 text-muted-foreground">{name}</span>
          <div className="h-1 flex-1 rounded bg-muted">
            <div className="h-full rounded bg-primary" style={{ width: `${Number(value) * 100}%` }} />
          </div>
          <span className="tabular-nums">{Number(value).toFixed(2)}</span>
        </div>
      ))}
    </div>

    {row.signals.reasons.map((r: any) => (
      <p key={r.code} className="mt-1 text-xs">{r.message}</p>
    ))}

    {row.do_not_auto_merge && (
      <p className="mt-2 text-xs text-destructive">
        A safety hazard is involved — review both reports individually.
      </p>
    )}

    <div className="mt-4 flex gap-2">
      <Button onClick={() => decide(row, "confirmed")}>Link as duplicate</Button>
      <Button variant="outline" onClick={() => decide(row, "rejected")}>
        Not a duplicate
      </Button>
    </div>
  </div>
))}
```

**There must be no "link all" button.** Every link is one explicit decision.

---

### A3. Add the safety review queue — **P1**

A filter for `requires_safety_review = true and safety_reviewed_at is null`,
pinned at the top of the dashboard. PS 9 requires safety-critical issues to be
flagged for prompt human review, and this is where that requirement becomes
visible.

```sql
select * from public.issues
where requires_safety_review = true and safety_reviewed_at is null
order by reported_at desc;
```

---

### A4. Use the insights engine for analytics — **P1**

Do not hand-roll the aggregations. Call it server-side:

```ts
import { buildInsights } from "@/lib/ai";

const { data: rows } = await supabase
  .from("issues")
  .select("id, title, category, location, status, priority, department, reported_at, resolved_at, duplicate_of");

const insights = buildInsights(
  (rows ?? []).map((r) => ({
    id: r.id,
    title: r.title,
    category: r.category,
    location: r.location,
    status: r.status,
    priority: r.priority,
    department: r.department,
    reportedAt: r.reported_at,      // snake_case -> camelCase
    resolvedAt: r.resolved_at,
    duplicateOf: r.duplicate_of,
  })),
);
```

You get, in one call:

- `totals` — every counter PS 9 section 5.E asks for
- `hotspots` — locations that keep producing the same problem, with a trend and
  a written reason (PS 9 differentiator 5)
- `byCategory`, `byDepartment` — with average resolution times
- `agingAlerts` — open issues past the response time their priority implies,
  ranked by *how badly* they overran rather than raw age
- `narrative` — ready-to-render sentences for the dashboard header

Rendering `insights.narrative` as a list at the top of the dashboard is about
four lines of code and makes the analytics feel finished.

### A5. Show when an admin overrode the AI — **P2**

```tsx
{issue.ai_suggested_category &&
 issue.ai_suggested_category !== issue.category && (
  <p className="text-xs text-muted-foreground">
    AI suggested {issue.ai_suggested_category}; changed to {issue.category}.
  </p>
)}
```

This is the audit trail the separate columns exist for, and it demonstrates
"AI-generated results are suggestions that administrators can review and
modify" — PS 9 section 5.B, verbatim.

### A6. Add an engine badge — **P2**

```tsx
<Badge variant="outline">
  {issue.ai_engine === "hybrid" ? "AI + rules" : "rules only"}
</Badge>
```

---

## Shared rules — please do not break these

These are not style preferences. Each one corresponds to an explicit PS 9
requirement, and each is covered by a test that will fail.

1. **Never auto-close, auto-merge or auto-delete on an AI suggestion.**
   PS 9 requires duplicates to be *linked to a main issue rather than silently
   discarded*, and requires AI output to be reviewable by a human.

2. **Never clear `requires_safety_review` without a named reviewer.**
   PS 9: *"Safety-critical issues must be flagged for prompt human review. AI
   must not independently suppress or close such reports."* The database
   trigger enforces this too.

3. **Never put the AI key in a `NEXT_PUBLIC_` variable.** That ships it to
   every visitor. Read it only through `readAiEnv()` in `lib/ai/config.ts`.

4. **Always render the reason alongside the suggestion.** A bare label is a
   guess; a label with its evidence is a recommendation. "Explainable priority
   recommendations" is PS 9 differentiator 2.

5. **Never block the core workflow on an AI call.** Wrap every call in
   try/catch and submit without suggestions on failure.

6. **Do not relabel the categories, priorities or statuses.** They are fixed by
   PS 9 and by database CHECK constraints. Import them from `@/types/ai`:
   `ISSUE_CATEGORIES`, `ISSUE_PRIORITIES`, `ISSUE_STATUSES`, `DEPARTMENTS`.

7. **Label sample data as sample data.** PS 9: *"Do not present simulated
   repairs, AI predictions, or sample complaints as real campus events."* My
   seed file prefixes every description with `[SAMPLE DATA]`; please keep it.

---

## API reference

All routes are `POST` except health. All return `Cache-Control: no-store`.

| Endpoint | Use it for | Needs candidates? |
|---|---|---|
| `/api/ai/analyze` | Everything in one call (server-side, on submit) | yes |
| `/api/ai/categorize` | Live suggestions while typing | no |
| `/api/ai/duplicates` | Duplicate check only | yes |
| `/api/ai/priority` | Re-score, or the "why?" panel | optional history |
| `/api/ai/insights` | Dashboard analytics (staff only) | n/a |
| `/api/ai/health` | Is the model up? (`GET`) | n/a |

### Error shape — one branch covers all of them

```json
{ "error": "validation_failed", "message": "Some fields are missing or invalid.",
  "fields": { "issue.title": "Title is required" } }
```

| Status | `error` | What to do |
|---|---|---|
| 400 | `invalid_json` | Fix the request body |
| 401 | `unauthenticated` | Sign the user in |
| 403 | `forbidden` | Staff-only endpoint |
| 405 | `method_not_allowed` | Use POST |
| 413 | `payload_too_large` | Send fewer candidates |
| 422 | `validation_failed` | Show `fields` inline on the form |
| 429 | `rate_limited` | Back off; honour `Retry-After` |
| 500 | `ai_failed` | Submit without suggestions |

Limits: 30 requests/minute per user, 256 KB body, 300 candidate issues,
4000-character descriptions. All in `API_LIMITS` in `lib/ai/config.ts`.

### Field-name reminder

Supabase returns `snake_case`; the AI module uses `camelCase`. The mapping is
only three fields, but forgetting it silently breaks duplicate detection
because `reportedAt` arrives undefined:

| Database | AI module |
|---|---|
| `reported_at` | `reportedAt` |
| `resolved_at` | `resolvedAt` |
| `duplicate_of` | `duplicateOf` |

---

## Verifying the integration

Run these in order. Each has a clear pass condition.

```bash
# 1. My module, standalone — should be 439 passing
npm test

# 2. Measured accuracy, no API key needed
npm run ai:eval
#    expect: categorization 92.9% | priority bands 100% | safety recall 100% | duplicate F1 100%

# 3. The PS 9 demo scenario, end to end in the terminal
npm run ai:demo

# 4. Is the AI layer live?
curl http://localhost:3000/api/ai/health
```

Then by hand, signed in:

1. Submit "water cooler leaking near main library" → suggests **Plumbing**,
   **High**, flagged for safety review (wet floor is a slip risk)
2. Submit a similar second report → duplicate warning appears
3. Admin dashboard → the pair is in the review queue with signal bars
4. Confirm the link → `issues.duplicate_of` is set, **both rows still exist**
5. Submit "projector not working in AB3 105" → **not** linked to an identical
   AB1 report, and the reason says why

Step 5 is the one worth rehearsing. Judges try to break duplicate detection,
and showing that it correctly *refuses* a match is more persuasive than showing
that it finds one.

---

## If you are short on time

Hour 10 and something is broken? Do these three and the AI story still lands:

1. **B2** (auth) — 10 minutes, without it every AI call 401s
2. **A1** (priority breakdown) — 20 minutes, no API call, highest impact
3. **B4** (analyze on create) — 20 minutes, makes everything else real

Skip B6, S3, S4, A5, A6. Set `AI_DISABLE_LLM=1` for a fully deterministic demo
that cannot be broken by venue wifi — accuracy is measured and reproducible in
that mode, so you lose nothing you need to claim.

---

## Questions I need answered

| # | Question | Blocks |
|---|---|---|
| 1 | Is the reporter column `issues.reporter_id`? | B1 RLS policy |
| 2 | Are the `profiles.role` values exactly `student`/`admin`/`authority`, with `profiles.department` for authorities? | B1, B2, B7 |
| 3 | Is there a `issues.duplicate_of` column already? | B4, B5 |
| 4 | Does `issue_updates` have a unique constraint? My seed uses `on conflict do nothing` | seed only |

Ping me with answers and I will adjust the SQL — none of these affect the
TypeScript module.
