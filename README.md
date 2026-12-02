# CampusFix — AI Intelligence Module (Member 4)

The intelligent features for **CampusFix**, our Genesis Hackathon entry for
**PS 9: Unified Campus and E-Governance Portal**.

AI-assisted categorization, explainable priority recommendation, duplicate
detection, department routing, recurring-issue analytics — and a rule-based
engine good enough to demo with the AI key removed.

```bash
npm install
npm run verify      # typecheck + 439 tests + accuracy report
npm run ai:demo     # the PS 9 demo scenario, end to end
```

---

## Measured, not asserted

Everything below is reproduced by `npm run ai:eval`, **with no API key
configured**:

```
categorization 92.9%  |  priority bands 100.0%  |  safety recall 100.0%  |  duplicate F1 100.0%  |  spam precision 100.0%
```

- 42 hand-labelled campus reports, 8 labelled duplicate pairs
- 17/17 safety hazards flagged, 0 false flags
- ~7 ms per full analysis against 25 candidate issues
- 439 tests passing

The labelled data is in `tests/fixtures/golden-issues.ts`, including the three
reports the classifier gets wrong and why.

---

## Why it is built this way

The rule engines are the product; the language model is an enhancement on top.

PS 9 section 7 requires that *"if AI integration is unavailable or fails, the
application should fall back to rule-based categorization and text similarity
so that the core workflow remains functional"*. Rather than treat that as an
error path bolted on at the end, the fallback **is** the main path — fast,
deterministic, offline, fully explainable — and the model refines it when
available.

Pull the API key and accuracy changes. Behaviour does not.

---

## Documentation

| File | What is in it |
|---|---|
| **[docs/INTEGRATION_CHANGES.md](docs/INTEGRATION_CHANGES.md)** | **Start here if you are Member 1, 2 or 3.** Every change your module needs, with the exact code, priority-ordered |
| [docs/TEST_PLAN.md](docs/TEST_PLAN.md) | Test cases for the student, admin and authority dashboards and the full workflow, known gaps, likely review questions |
| [docs/MEMBER4_AI_MODULE.md](docs/MEMBER4_AI_MODULE.md) | How each engine works, the design decisions, the bugs the tests caught, tuning guide |
| `supabase/01_ai_schema_additions.sql` | Schema additions — run after the base schema |
| `src/types/ai.ts` | The shared contract everyone imports |

---

## Commands

| Command | Does |
|---|---|
| `npm test` | 439 tests |
| `npm run typecheck` | Strict TypeScript |
| `npm run ai:eval` | Accuracy report with per-category precision/recall |
| `npm run ai:demo` | The PS 9 demo scenario, printed step by step |
| `npm run verify` | All of the above |
| `npx tsx scripts/calibrate.ts` | Priority band calibration against the golden set |
| `npx tsx scripts/calibrate-duplicates.ts` | Duplicate threshold separation |
| `npx tsx scripts/seed-demo.ts` | Generate demo seed SQL |

---

## Quick API tour

```ts
import { analyzeIssue } from "@/lib/ai";

const analysis = await analyzeIssue(
  {
    title: "Water dispenser leaking near main library",
    description: "the water cooler outside the library entrance is leaking, floor is wet",
    location: "Main Library, Ground Floor",
  },
  { existingIssues: openIssues },
);

analysis.category.category          // "Plumbing"
analysis.priority.priority          // "High"
analysis.priority.score             // 40.26
analysis.priority.factors           // six factors, each with value x weight = points
analysis.scores                     // severity / safetyRisk / urgency / frequency, 0-100
analysis.spam.suspicion             // none | low | elevated | high (advisory, never rejects)
analysis.priority.requiresHumanReview  // true — wet floor is a slip hazard
analysis.department.department       // "Plumbing and Water Supply"
analysis.duplicates.best            // the matching report, with per-signal scores
analysis.meta.engine                // "rules" | "hybrid" | "llm-unavailable"
```

HTTP endpoints: `/api/ai/analyze`, `/api/ai/categorize`, `/api/ai/duplicates`,
`/api/ai/priority`, `/api/ai/insights`, `/api/ai/health`.

---

## Environment

```bash
GEMINI_API_KEY=...      # optional — server-side only, never NEXT_PUBLIC_
GEMINI_MODEL=gemini-2.0-flash
AI_DISABLE_LLM=0        # 1 forces rules-only mode
AI_REQUIRE_AUTH=1       # 0 for local dev only
```

See `.env.example`.

---

## What this module will not do

By design, and because PS 9 requires it:

- It never closes, merges or deletes an issue. Every duplicate link is an
  explicit administrator decision; confirmed duplicates are **linked to a main
  issue, not discarded**.
- It never downgrades or clears a safety flag. The model may raise urgency if
  it can justify it; it can never lower it. Enforced in code, in tests, and by
  a database trigger.
- It never claims certainty. Every suggestion carries a confidence score and
  the evidence behind it, and says so when the model was unavailable.
