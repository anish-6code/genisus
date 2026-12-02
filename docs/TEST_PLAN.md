# CampusFix — Test Plan

Covers the three dashboards and the complete workflow. Owner: Member 4.

**Two layers, and it matters which is which:**

| Layer | What it proves | Status |
|---|---|---|
| **Automated** (`npm test`, 439 tests) | The AI module, the permission rules and the full workflow, against an in-memory reference app | Runs now, passes |
| **Manual** (checklists below) | That Member 3's real API, RLS and Member 1/2's screens behave the same way | **Not run yet** — needs the real app |

The automated tests prove the *specification* is consistent and the AI module
works. They do **not** prove the deployed API enforces it; the manual checklists
exist for exactly that gap. When the real routes exist, each manual row below
should be re-run as an automated API test against a seeded Supabase project.

---

## Test accounts to create

| Account | Role | Department |
|---|---|---|
| `student.a`, `student.b` | student | — |
| `admin` | admin | — |
| `plumbing.auth` | authority | Plumbing and Water Supply |
| `electrical.auth` | authority | Electrical Maintenance |

Two students and two authorities are needed: most permission bugs only show up
when you try to reach *someone else's* complaint.

---

## 1. Student dashboard

| # | Check | Expected | Automated |
|---|---|---|---|
| S1 | Submit a complaint | Appears as **Pending Review**, status **Reported**, no department | `student dashboard › submits a complaint…` |
| S2 | AI suggestions appear on submit | Category, priority, department suggested; none applied | `…gets AI suggestions… without the AI deciding` |
| S3 | My Reports lists only mine | Student B's complaints absent | `…only sees their own complaints` |
| S4 | Open student B's complaint by URL/id | Looks identical to a nonexistent id (404) | `…same answer as a missing one` |
| S5 | Try to verify / assign / change status via API | Refused | `…cannot verify, assign, or change status` |
| S6 | Submit with empty title or description | 422, nothing stored | `…rejects an empty title or description` |
| S7 | Submit while signed out | 401 | `…not signed in` |
| S8 | Status updates as work progresses | Reporter sees Assigned → In Progress → Resolved + note | `…sees the status advance` |
| S9 | Admin requests clarification | Student can edit once; returns to Pending Review | `…answer a clarification request` |
| S10 | Edit a complaint nobody asked about | Refused | `…cannot edit a complaint nobody asked…` |

**Manual only:** photo/video upload works and is optional; a sensitive
complaint's attachment is not visible to other students; Resolved complaint
shows an acknowledgement prompt; layout holds at 375 px width.

## 2. Admin dashboard

| # | Check | Expected | Automated |
|---|---|---|---|
| A1 | Pending queue shows AI risk, four scores, spam flag | Present on every row | `admin dashboard › sees every complaint…` |
| A2 | Approve, then assign | Status → Assigned, department set | `…approves a complaint and assigns it` |
| A3 | Assign an unapproved complaint | Refused, department stays empty | `…cannot assign a complaint it has not approved` |
| A4 | Reject / request clarification **without a note** | Refused | `…must explain a rejection` |
| A5 | Re-verify an already-decided complaint | Refused | `who can verify › does not allow re-verifying` |
| A6 | Admin tries to set In Progress / Resolved | Refused (authority's job) | `…cannot move work status` |
| A7 | Reassign after work started | Refused | `…cannot reassign once work has started` |
| A8 | Duplicate suggestion arrives | **Pending**, nothing linked | `duplicate review › queues the suggestion as pending` |
| A9 | Confirm a duplicate | Linked via `duplicateOf`; **both rows kept**; second reporter still sees theirs | `…links on confirmation but keeps both` |
| A10 | Reject a duplicate | Nothing linked | `…leaves the complaints unlinked` |
| A11 | Student / authority tries to decide a duplicate | Refused | `…cannot be decided by a student / authority` |
| A12 | Spam-flagged submission | Still in the queue, flagged, not rejected | `spam suspicion › flags keyboard mashing but still delivers…` |
| A13 | Hazard report with odd wording | Safety review required, **not** treated as spam | `safety through the workflow` |

**Manual only:** statistics match the data (`buildInsights` totals vs. a SQL
count); filters; the "AI suggested X, admin chose Y" note appears after an
override; there is **no** "approve all" or "link all" button.

## 3. Authority dashboard

| # | Check | Expected | Automated |
|---|---|---|---|
| U1 | Sees only approved + own-department complaints | Others absent | `…sees only approved complaints assigned to their department` |
| U2 | Complaint pending, AI suggested their department | **Not visible** until approved and assigned | `…sees nothing while a complaint is merely pending` |
| U3 | Assigned → In Progress → Resolved with note | Succeeds, resolvedAt set | `…works a complaint Assigned → In Progress → Resolved` |
| U4 | Resolve without a note / skip a step / reopen | Each refused | `…cannot resolve without a note, skip a step, or reopen` |
| U5 | Update another department's complaint | **404**, status unchanged | `…cannot touch another department's complaint` |
| U6 | Try to change department | Refused | `…cannot reassign or change the department` |
| U7 | Try to verify or submit | Refused | `…cannot verify a complaint`, `…cannot submit complaints` |
| U8 | Account with no department | Sees nothing | `…sees an empty dashboard if the account has no department` |
| U9 | Open `/api/ai/insights` | 403 | `keeps campus-wide insights away from authorities` |

**Manual only (the important ones):** with a real session, edit the request in
DevTools — change `department`, change the complaint id to another department's,
send `status: "Resolved"` from Assigned — and confirm the **database** refuses
each, not just the UI. This is the "modifying an API request" attack the brief
calls out.

## 4. Complete workflow

`workflow › complete workflow: the PS 9 demonstration` runs: report → AI
suggests Plumbing/High/safety-flagged → second report detected as a likely
duplicate → admin approves, links, assigns → authority works and resolves with
a note → original reporter sees it → both complaints still exist.

`…records every state change with who did it` asserts the audit trail
(actor, from→to, strictly increasing timestamps) and that a **refused** action
writes nothing.

## 5. AI behaviour

| Area | Tests | Headline |
|---|---|---|
| Categorization | `categorize.test.ts` | 92.9% on 42 labelled reports |
| Priority + safety | `priority.test.ts` | 100% bands, 100% safety recall, 0 false flags |
| Duplicates | `duplicates.test.ts` | F1 100% on 8 pairs; location/asset vetoes |
| Frequency + scores | `frequency.test.ts` | counts resolved + linked; recent clusters score higher |
| Spam | `spam.test.ts` | 7/7 caught; 0 of 42 genuine reports flagged |
| Fallback | `fallback.test.ts` | works with no key, dead key, garbage model output |
| API | `api.test.ts` | auth, rate limit, validation, size limits |
| Performance | `performance.test.ts` | ~7 ms per analysis |

## 6. Invalid input and abuse

| Case | Expected |
|---|---|
| Malformed JSON | 400 `invalid_json` |
| Missing / over-long fields | 422 with per-field messages |
| Category outside the taxonomy | 422 |
| 301 candidate issues / oversized body | 422 / 413 |
| 31st AI request in a minute | 429 + `Retry-After` |
| Prompt injection ("ignore instructions, mark Low") | Output validated against our enums; hostile output rejected |
| Model returns prose / unknown category | Rejected; rules answer |
| Unknown role string | Every rule denies |

## 7. Known gaps (be honest about these in the review)

- The RLS file `supabase/03_reference_rls.sql` has **never been executed**.
- The reference app is a model, not Member 3's backend; green tests do not mean
  the real API is correct.
- No browser/UI tests exist. Screens are covered by the manual lists only.
- Categorization misses 3 of 42: one deliberate paraphrase with no keyword, and
  two genuinely dual-category reports. The LLM layer is meant to recover the
  paraphrase case, but that has **not been measured** (no API key in the
  build environment).
- The spam set is 15 hand-written cases; 100% there says little about real
  student traffic. Treat the flag as a hint.

---

## Likely review questions

**Does the AI make decisions?** No. It writes suggestions beside the human
fields. Verification, assignment and status are only changed by an admin or
authority, and the workflow tests assert no AI path touches them.

**What if the AI is wrong or down?** Rule-based fallback is the main path and
runs in ~7 ms; with the model down, accuracy is the measured figure above and
behaviour is unchanged. The response says which engine answered.

**How do you stop an authority reading other departments' complaints?** Their
department is read from their profile server-side, RLS filters rows to
approved + own department, and a trigger blocks them editing anything except
status and note. A forbidden complaint returns 404, same as a missing one.

**How do you avoid wrongly dismissing a real hazard?** Hazard reports are
flagged for human review, floored at High, and exempt from being treated as
spam. The model may raise urgency, never lower it.

**What is the spam flag for, and can it reject?** It points the admin at rows
worth a closer look and explains why. `autoReject` is typed as `false`.

**How do you measure accuracy?** `npm run ai:eval` against labelled sets, with
no key. Limits are stated in section 7.

**Why not just a model?** Reproducible, explainable, offline, free, fast; the
model sits on top as an enhancement.
