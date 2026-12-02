/**
 * Workflow tests for all three dashboards and the complete journey.
 *
 * Organised by the dashboard a person would be sitting at, so a failure reads
 * as "the authority dashboard lets someone do X" rather than as an abstract
 * rule violation. Each section pairs the things the role CAN do with the
 * things it must NOT be able to do, since the second half is where real
 * permission bugs hide.
 *
 * The first block tests the rules directly (a table, easy to eyeball); the
 * rest drive them through the in-memory reference app together with the real
 * AI module.
 */

import { describe, expect, it } from "vitest";
import {
  canAssign,
  canChangeDepartment,
  canRespondToClarification,
  canUpdateStatus,
  canVerify,
  canViewComplaint,
  STATUS_TRANSITIONS,
  type Actor,
  type ComplaintState,
} from "@/lib/workflow/rules";
import { ISSUE_STATUSES } from "@/types/ai";
import {
  admin,
  electrical,
  plumbing,
  ReferenceApp,
  students,
  type Row,
} from "./helpers/reference-workflow";

const leak = {
  title: "Water dispenser leaking near main library",
  description:
    "the water cooler outside the main library entrance is leaking continuously and the floor is wet",
  location: "Main Library, Ground Floor Entrance",
};

const state = (over: Partial<ComplaintState> = {}): ComplaintState => ({
  reporterId: "student-a",
  verification: "Pending Review",
  status: "Reported",
  department: null,
  ...over,
});

const approvedAssigned = (over: Partial<ComplaintState> = {}) =>
  state({
    verification: "Approved",
    status: "Assigned",
    department: "Plumbing and Water Supply",
    ...over,
  });

/** Submit as student A, approve, assign to plumbing. Returns the app and id. */
function assignedComplaint() {
  const app = new ReferenceApp();
  const submitted = app.submit(students.a, leak);
  if (!submitted.ok) throw new Error(submitted.reason);
  const id = submitted.row.id;
  expect(app.verify(admin, id, "Approved").ok).toBe(true);
  expect(app.assign(admin, id, "Plumbing and Water Supply").ok).toBe(true);
  return { app, id };
}

/* ============================================================================
 * The rules, as a table
 * ========================================================================= */

describe("permission rules", () => {
  describe("who can view a complaint", () => {
    const cases: Array<[string, Actor, ComplaintState, boolean]> = [
      ["student views their own", students.a, state(), true],
      ["student views someone else's", students.b, state(), false],
      ["admin views a pending one", admin, state(), true],
      ["admin views a rejected one", admin, state({ verification: "Rejected" }), true],
      ["authority views approved, own department", plumbing, approvedAssigned(), true],
      ["authority views approved, other department", electrical, approvedAssigned(), false],
      ["authority views pending, own department", plumbing, state({ department: "Plumbing and Water Supply" }), false],
      ["authority views rejected, own department", plumbing, approvedAssigned({ verification: "Rejected" }), false],
      ["authority views approved but unassigned", plumbing, state({ verification: "Approved" }), false],
    ];
    it.each(cases)("%s -> %s", (_name, actor, complaint, expected) => {
      expect(canViewComplaint(actor, complaint).allowed).toBe(expected);
    });

    it("denies an authority account that has no department", () => {
      const orphan: Actor = { userId: "auth-x", role: "authority", department: null };
      expect(canViewComplaint(orphan, approvedAssigned()).allowed).toBe(false);
    });

    it("denies an unauthenticated actor", () => {
      const nobody = { userId: "", role: "student" } as Actor;
      expect(canViewComplaint(nobody, state({ reporterId: "" })).allowed).toBe(false);
    });

    it("denies a role it does not recognise", () => {
      const rogue = { userId: "x", role: "superuser" } as unknown as Actor;
      expect(canViewComplaint(rogue, state()).allowed).toBe(false);
      expect(canVerify(rogue, state(), "Approved").allowed).toBe(false);
    });
  });

  describe("who can verify", () => {
    it("lets an admin approve a pending complaint", () => {
      expect(canVerify(admin, state(), "Approved").allowed).toBe(true);
    });
    it.each([
      ["student", students.a],
      ["authority", plumbing],
    ])("refuses a %s", (_role, actor) => {
      expect(canVerify(actor, state(), "Approved").allowed).toBe(false);
    });
    it.each(["Rejected", "Clarification Requested"] as const)(
      "requires a note to mark a complaint %s",
      (decision) => {
        expect(canVerify(admin, state(), decision).allowed).toBe(false);
        expect(canVerify(admin, state(), decision, "   ").allowed).toBe(false);
        expect(canVerify(admin, state(), decision, "Photo is unclear.").allowed).toBe(true);
      },
    );
    it("does not allow re-verifying a decided complaint", () => {
      expect(canVerify(admin, state({ verification: "Approved" }), "Rejected", "x").allowed).toBe(false);
      expect(canVerify(admin, state({ verification: "Rejected" }), "Approved").allowed).toBe(false);
    });
    it("allows deciding again after clarification was requested", () => {
      expect(
        canVerify(admin, state({ verification: "Clarification Requested" }), "Approved").allowed,
      ).toBe(true);
    });
  });

  describe("who can assign", () => {
    it("lets an admin assign an approved complaint", () => {
      expect(canAssign(admin, state({ verification: "Approved" }), "Plumbing and Water Supply").allowed).toBe(true);
    });
    it("refuses assigning an unapproved complaint", () => {
      for (const verification of ["Pending Review", "Rejected", "Clarification Requested"] as const) {
        expect(canAssign(admin, state({ verification }), "Plumbing and Water Supply").allowed).toBe(false);
      }
    });
    it("refuses a department that does not exist", () => {
      expect(canAssign(admin, state({ verification: "Approved" }), "Ministry of Magic" as never).allowed).toBe(false);
    });
    it("refuses reassignment once work has started", () => {
      expect(
        canAssign(admin, approvedAssigned({ status: "In Progress" }), "Electrical Maintenance").allowed,
      ).toBe(false);
    });
    it("allows reassignment while still Assigned", () => {
      expect(canAssign(admin, approvedAssigned(), "Electrical Maintenance").allowed).toBe(true);
    });
    it.each([
      ["student", students.a],
      ["authority", plumbing],
    ])("refuses a %s", (_role, actor) => {
      expect(canAssign(actor, state({ verification: "Approved" }), "Plumbing and Water Supply").allowed).toBe(false);
    });
  });

  describe("who can update work status", () => {
    it("lets the assigned authority start work", () => {
      expect(canUpdateStatus(plumbing, approvedAssigned(), "In Progress").allowed).toBe(true);
    });
    it("lets the authority resolve with a note", () => {
      expect(
        canUpdateStatus(plumbing, approvedAssigned({ status: "In Progress" }), "Resolved", "Replaced the valve.").allowed,
      ).toBe(true);
    });
    it("requires a resolution note to resolve", () => {
      const inProgress = approvedAssigned({ status: "In Progress" });
      expect(canUpdateStatus(plumbing, inProgress, "Resolved").allowed).toBe(false);
      expect(canUpdateStatus(plumbing, inProgress, "Resolved", "  ").allowed).toBe(false);
    });
    it("refuses to skip a step", () => {
      expect(canUpdateStatus(plumbing, approvedAssigned(), "Resolved", "done").allowed).toBe(false);
    });
    it("refuses to go backwards", () => {
      expect(
        canUpdateStatus(plumbing, approvedAssigned({ status: "In Progress" }), "Assigned").allowed,
      ).toBe(false);
    });
    it("treats Resolved as final", () => {
      const done = approvedAssigned({ status: "Resolved" });
      for (const next of ISSUE_STATUSES) {
        expect(canUpdateStatus(plumbing, done, next, "again").allowed).toBe(false);
      }
    });
    it("refuses an authority from another department", () => {
      expect(canUpdateStatus(electrical, approvedAssigned(), "In Progress").allowed).toBe(false);
    });
    it("refuses an authority on an unapproved complaint", () => {
      expect(
        canUpdateStatus(plumbing, approvedAssigned({ verification: "Pending Review" }), "In Progress").allowed,
      ).toBe(false);
    });
    it.each([
      ["student", students.a],
      ["admin", admin],
    ])("refuses a %s", (_role, actor) => {
      expect(canUpdateStatus(actor, approvedAssigned(), "In Progress").allowed).toBe(false);
    });
    it("never lets an edit stand in for the admin's assignment step", () => {
      expect(canUpdateStatus(plumbing, approvedAssigned({ status: "Reported" }), "Assigned").allowed).toBe(false);
    });
  });

  describe("department changes", () => {
    it("is admin-only", () => {
      expect(canChangeDepartment(admin).allowed).toBe(true);
      expect(canChangeDepartment(plumbing).allowed).toBe(false);
      expect(canChangeDepartment(students.a).allowed).toBe(false);
    });
  });

  describe("student clarification", () => {
    it("is allowed only for the owner, and only when asked", () => {
      const asked = state({ verification: "Clarification Requested" });
      expect(canRespondToClarification(students.a, asked).allowed).toBe(true);
      expect(canRespondToClarification(students.b, asked).allowed).toBe(false);
      expect(canRespondToClarification(students.a, state()).allowed).toBe(false);
      expect(canRespondToClarification(admin, asked).allowed).toBe(false);
    });
  });

  it("every denial and every allowance explains itself", () => {
    const decisions = [
      canViewComplaint(students.b, state()),
      canVerify(students.a, state(), "Approved"),
      canAssign(admin, state(), "Plumbing and Water Supply"),
      canUpdateStatus(plumbing, approvedAssigned(), "Resolved", "x"),
      canViewComplaint(students.a, state()),
    ];
    for (const d of decisions) expect(d.reason.length).toBeGreaterThan(10);
  });

  it("only ever moves status forward", () => {
    for (const from of ISSUE_STATUSES) {
      for (const to of STATUS_TRANSITIONS[from]) {
        expect(ISSUE_STATUSES.indexOf(to)).toBe(ISSUE_STATUSES.indexOf(from) + 1);
      }
    }
    expect(STATUS_TRANSITIONS.Resolved).toHaveLength(0);
  });
});

/* ============================================================================
 * Student dashboard
 * ========================================================================= */

describe("student dashboard", () => {
  it("submits a complaint and tracks it as Pending Review", () => {
    const app = new ReferenceApp();
    const result = app.submit(students.a, leak);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.row.verification).toBe("Pending Review");
    expect(result.row.status).toBe("Reported");
    expect(result.row.department).toBeNull();
    expect(app.list(students.a)).toHaveLength(1);
  });

  it("gets AI suggestions on submit, without the AI deciding anything", () => {
    const app = new ReferenceApp();
    const result = app.submit(students.a, leak);
    if (!result.ok) throw new Error(result.reason);
    expect(result.row.ai.suggestedCategory).toBe("Plumbing");
    expect(result.row.ai.suggestedDepartment).toBe("Plumbing and Water Supply");
    // Suggested, not applied.
    expect(result.row.department).toBeNull();
    expect(result.row.verification).toBe("Pending Review");
    expect(result.row.duplicateOf).toBeNull();
  });

  it("only sees their own complaints", () => {
    const app = new ReferenceApp();
    app.submit(students.a, leak);
    app.submit(students.b, {
      title: "Projector not working in AB1 204",
      description: "the projector in room 204 is not turning on at all",
      location: "AB1 Block, Room 204",
    });
    expect(app.list(students.a)).toHaveLength(1);
    expect(app.list(students.b)).toHaveLength(1);
    expect(app.list(students.a)[0]!.reporterId).toBe("student-a");
  });

  it("cannot open another student's complaint, and gets the same answer as a missing one", () => {
    const app = new ReferenceApp();
    const mine = app.submit(students.a, leak);
    if (!mine.ok) throw new Error(mine.reason);
    const forbidden = app.get(students.b, mine.row.id);
    const missing = app.get(students.b, "issue-9999");
    expect(forbidden).toEqual(missing);
    expect(forbidden.ok).toBe(false);
  });

  it("cannot verify, assign, or change status", () => {
    const { app, id } = assignedComplaint();
    expect(app.verify(students.a, id, "Rejected", "x").ok).toBe(false);
    expect(app.assign(students.a, id, "Electrical Maintenance").ok).toBe(false);
    expect(app.updateStatus(students.a, id, "In Progress").ok).toBe(false);
  });

  it("rejects an empty title or description with 422", () => {
    const app = new ReferenceApp();
    for (const bad of [
      { ...leak, title: "" },
      { ...leak, description: "   " },
    ]) {
      const result = app.submit(students.a, bad);
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.status).toBe(422);
    }
    expect(app.rows.size).toBe(0);
  });

  it("rejects a submission from someone who is not signed in", () => {
    const app = new ReferenceApp();
    const result = app.submit({ userId: "", role: "student" }, leak);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.status).toBe(401);
  });

  it("cannot submit as an admin or authority account", () => {
    const app = new ReferenceApp();
    expect(app.submit(admin, leak).ok).toBe(false);
    expect(app.submit(plumbing, leak).ok).toBe(false);
  });

  it("sees the status advance as the work progresses", () => {
    const { app, id } = assignedComplaint();
    expect((app.get(students.a, id) as { row: Row }).row.status).toBe("Assigned");
    app.updateStatus(plumbing, id, "In Progress");
    expect((app.get(students.a, id) as { row: Row }).row.status).toBe("In Progress");
    app.updateStatus(plumbing, id, "Resolved", "Replaced the valve.");
    const final = (app.get(students.a, id) as { row: Row }).row;
    expect(final.status).toBe("Resolved");
    expect(final.resolutionNote).toBe("Replaced the valve.");
  });

  it("can answer a clarification request, which returns it to the admin queue", () => {
    const app = new ReferenceApp();
    const submitted = app.submit(students.a, leak);
    if (!submitted.ok) throw new Error(submitted.reason);
    const id = submitted.row.id;

    app.verify(admin, id, "Clarification Requested", "Which side of the entrance?");
    const reply = app.respond(students.a, id, { description: `${leak.description}, on the left side` });
    expect(reply.ok).toBe(true);
    expect((app.get(students.a, id) as { row: Row }).row.verification).toBe("Pending Review");
  });

  it("cannot edit a complaint nobody asked them to clarify", () => {
    const app = new ReferenceApp();
    const submitted = app.submit(students.a, leak);
    if (!submitted.ok) throw new Error(submitted.reason);
    expect(app.respond(students.a, submitted.row.id, { description: "changed" }).ok).toBe(false);
  });
});

/* ============================================================================
 * Admin dashboard
 * ========================================================================= */

describe("admin dashboard", () => {
  it("sees every complaint with its AI suggestions, scores and spam flag", () => {
    const app = new ReferenceApp();
    app.submit(students.a, leak);
    app.submit(students.b, { ...leak, title: "Fan not working", description: "ceiling fan not working in room", location: "AB3 Block, Room 102" });
    const rows = app.list(admin);
    expect(rows).toHaveLength(2);
    const first = rows[0]!;
    expect(first.ai.riskScore).toBeGreaterThan(0);
    expect(first.ai.scores.safetyRisk.score).toBeGreaterThanOrEqual(0);
    expect(first.ai.scores.frequency).toBeDefined();
    expect(first.ai.spam.suspicion).toBeDefined();
  });

  it("approves a complaint and assigns it, which moves it to Assigned", () => {
    const app = new ReferenceApp();
    const s = app.submit(students.a, leak);
    if (!s.ok) throw new Error(s.reason);
    expect(app.verify(admin, s.row.id, "Approved").ok).toBe(true);
    const assigned = app.assign(admin, s.row.id, "Plumbing and Water Supply");
    expect(assigned.ok).toBe(true);
    if (assigned.ok) {
      expect(assigned.row.status).toBe("Assigned");
      expect(assigned.row.department).toBe("Plumbing and Water Supply");
    }
  });

  it("cannot assign a complaint it has not approved", () => {
    const app = new ReferenceApp();
    const s = app.submit(students.a, leak);
    if (!s.ok) throw new Error(s.reason);
    const result = app.assign(admin, s.row.id, "Plumbing and Water Supply");
    expect(result.ok).toBe(false);
    expect(app.rows.get(s.row.id)!.department).toBeNull();
  });

  it("must explain a rejection", () => {
    const app = new ReferenceApp();
    const s = app.submit(students.a, leak);
    if (!s.ok) throw new Error(s.reason);
    expect(app.verify(admin, s.row.id, "Rejected").ok).toBe(false);
    expect(app.verify(admin, s.row.id, "Rejected", "Duplicate of an already-resolved job.").ok).toBe(true);
  });

  it("cannot move work status; that belongs to the authority", () => {
    const { app, id } = assignedComplaint();
    const result = app.updateStatus(admin, id, "In Progress");
    expect(result.ok).toBe(false);
    expect(app.rows.get(id)!.status).toBe("Assigned");
  });

  it("cannot reassign once work has started", () => {
    const { app, id } = assignedComplaint();
    app.updateStatus(plumbing, id, "In Progress");
    expect(app.assign(admin, id, "Electrical Maintenance").ok).toBe(false);
  });

  describe("duplicate review", () => {
    function pair() {
      const app = new ReferenceApp();
      const first = app.submit(students.a, leak);
      const second = app.submit(students.b, {
        title: "Leaking water cooler at library entrance",
        description: "water is coming out of the drinking water unit near the library door, the floor is wet",
        location: "Main Library Entrance",
      });
      if (!first.ok || !second.ok) throw new Error("setup failed");
      return { app, first: first.row, second: second.row };
    }

    it("queues the suggestion as pending and links nothing by itself", () => {
      const { app, second } = pair();
      expect(app.relationships.length).toBeGreaterThan(0);
      expect(app.relationships.every((r) => r.reviewStatus === "pending")).toBe(true);
      expect(second.duplicateOf).toBeNull();
    });

    it("links on confirmation but keeps both complaints", () => {
      const { app, first, second } = pair();
      const result = app.decideDuplicate(admin, app.relationships[0]!.id, "confirmed");
      expect(result.ok).toBe(true);
      expect(app.rows.get(second.id)!.duplicateOf).toBe(first.id);
      expect(app.rows.size).toBe(2);
      // The second reporter can still see and follow their own report.
      expect(app.list(students.b)).toHaveLength(1);
    });

    it("leaves the complaints unlinked when rejected", () => {
      const { app, second } = pair();
      app.decideDuplicate(admin, app.relationships[0]!.id, "rejected");
      expect(app.rows.get(second.id)!.duplicateOf).toBeNull();
    });

    it.each([
      ["student", students.a],
      ["authority", plumbing],
    ])("cannot be decided by a %s", (_role, actor) => {
      const { app } = pair();
      const result = app.decideDuplicate(actor, app.relationships[0]!.id, "confirmed");
      expect(result.ok).toBe(false);
      expect(app.relationships[0]!.reviewStatus).toBe("pending");
    });
  });
});

/* ============================================================================
 * Authority dashboard
 * ========================================================================= */

describe("authority dashboard", () => {
  it("sees only approved complaints assigned to their department", () => {
    const app = new ReferenceApp();
    const a = app.submit(students.a, leak);
    const b = app.submit(students.b, {
      title: "Tube light not working in CSE lab",
      description: "the tube light above the third row is not working since two days",
      location: "AB2 Block, CSE Lab 305",
    });
    const c = app.submit(students.a, {
      title: "Projector not working in AB1 204",
      description: "the projector in room 204 is not turning on at all",
      location: "AB1 Block, Room 204",
    });
    if (!a.ok || !b.ok || !c.ok) throw new Error("setup failed");

    app.verify(admin, a.row.id, "Approved");
    app.assign(admin, a.row.id, "Plumbing and Water Supply");
    app.verify(admin, b.row.id, "Approved");
    app.assign(admin, b.row.id, "Electrical Maintenance");
    // c stays Pending Review.

    expect(app.list(plumbing).map((r) => r.id)).toEqual([a.row.id]);
    expect(app.list(electrical).map((r) => r.id)).toEqual([b.row.id]);
  });

  it("sees nothing while a complaint is merely pending, even if the AI suggested their department", () => {
    const app = new ReferenceApp();
    const s = app.submit(students.a, leak);
    if (!s.ok) throw new Error(s.reason);
    expect(s.row.ai.suggestedDepartment).toBe("Plumbing and Water Supply");
    expect(app.list(plumbing)).toHaveLength(0);
    expect(app.get(plumbing, s.row.id).ok).toBe(false);
  });

  it("works a complaint Assigned -> In Progress -> Resolved with a note", () => {
    const { app, id } = assignedComplaint();
    expect(app.updateStatus(plumbing, id, "In Progress").ok).toBe(true);
    expect(app.updateStatus(plumbing, id, "Resolved", "Replaced the faulty valve.").ok).toBe(true);
    const row = app.rows.get(id)!;
    expect(row.status).toBe("Resolved");
    expect(row.resolvedAt).not.toBeNull();
  });

  it("cannot resolve without a note, skip a step, or reopen", () => {
    const { app, id } = assignedComplaint();
    expect(app.updateStatus(plumbing, id, "Resolved", "done").ok).toBe(false); // skipped
    app.updateStatus(plumbing, id, "In Progress");
    expect(app.updateStatus(plumbing, id, "Resolved").ok).toBe(false); // no note
    app.updateStatus(plumbing, id, "Resolved", "Fixed.");
    expect(app.updateStatus(plumbing, id, "In Progress").ok).toBe(false); // reopen
    expect(app.rows.get(id)!.status).toBe("Resolved");
  });

  it("cannot touch another department's complaint, and cannot tell it exists", () => {
    const { app, id } = assignedComplaint();
    const attempt = app.updateStatus(electrical, id, "In Progress");
    expect(attempt.ok).toBe(false);
    if (!attempt.ok) expect(attempt.status).toBe(404);
    expect(app.rows.get(id)!.status).toBe("Assigned");
  });

  it("cannot reassign or change the department, however the request is shaped", () => {
    const { app, id } = assignedComplaint();
    // The attacker asks to "assign" the complaint to themselves or elsewhere.
    expect(app.assign(plumbing, id, "Electrical Maintenance").ok).toBe(false);
    expect(app.assign(electrical, id, "Electrical Maintenance").ok).toBe(false);
    expect(app.rows.get(id)!.department).toBe("Plumbing and Water Supply");
  });

  it("cannot verify a complaint", () => {
    const { app, id } = assignedComplaint();
    expect(app.verify(plumbing, id, "Rejected", "no").ok).toBe(false);
  });

  it("cannot submit complaints", () => {
    expect(new ReferenceApp().submit(plumbing, leak).ok).toBe(false);
  });

  it("sees an empty dashboard if the account has no department", () => {
    const { app } = assignedComplaint();
    const orphan: Actor = { userId: "auth-orphan", role: "authority", department: null };
    expect(app.list(orphan)).toHaveLength(0);
  });
});

/* ============================================================================
 * The complete journey (PS 9 section 10)
 * ========================================================================= */

describe("complete workflow: the PS 9 demonstration", () => {
  it("runs report -> duplicate -> review -> assign -> resolve -> reporter sees it", () => {
    const app = new ReferenceApp();

    // 1. A student reports the leak; CampusFix suggests Plumbing and a priority.
    const first = app.submit(students.a, leak);
    if (!first.ok) throw new Error(first.reason);
    expect(first.row.ai.suggestedCategory).toBe("Plumbing");
    expect(["High", "Critical"]).toContain(first.row.ai.suggestedPriority);
    expect(first.row.requiresSafetyReview).toBe(true); // wet floor

    // 2. Another student reports the same problem; the first is flagged.
    const second = app.submit(students.b, {
      title: "Leaking water cooler at library entrance",
      description: "water is coming out of the drinking water unit near the library door, the floor is wet",
      location: "Main Library Entrance",
    });
    if (!second.ok) throw new Error(second.reason);
    const best = second.analysis.duplicates.best;
    expect(best?.issueId).toBe(first.row.id);
    expect(best?.verdict).toBe("likely_duplicate");
    expect(second.analysis.frequency.similarCount).toBeGreaterThanOrEqual(1);

    // 3. The admin approves, links the duplicate, and assigns a department.
    expect(app.list(admin)).toHaveLength(2);
    expect(app.verify(admin, first.row.id, "Approved").ok).toBe(true);
    expect(app.verify(admin, second.row.id, "Approved").ok).toBe(true);
    expect(app.decideDuplicate(admin, app.relationships[0]!.id, "confirmed").ok).toBe(true);
    expect(app.assign(admin, first.row.id, "Plumbing and Water Supply").ok).toBe(true);

    // 4. The authority sees it, works it, and resolves it with a note.
    expect(app.list(plumbing).map((r) => r.id)).toContain(first.row.id);
    expect(app.updateStatus(plumbing, first.row.id, "In Progress").ok).toBe(true);
    expect(app.updateStatus(plumbing, first.row.id, "Resolved", "Replaced the leaking valve.").ok).toBe(true);

    // 5. The original reporter sees the outcome and the history.
    const seen = app.get(students.a, first.row.id);
    expect(seen.ok).toBe(true);
    if (seen.ok) {
      expect(seen.row.status).toBe("Resolved");
      expect(seen.row.resolutionNote).toBe("Replaced the leaking valve.");
    }

    // Both complaints survive; the duplicate was linked, never deleted.
    expect(app.rows.size).toBe(2);
    expect(app.rows.get(second.row.id)!.duplicateOf).toBe(first.row.id);
  });

  it("records every state change with who did it", () => {
    const { app, id } = assignedComplaint();
    app.updateStatus(plumbing, id, "In Progress");
    app.updateStatus(plumbing, id, "Resolved", "Fixed.");

    const trail = app.audit.filter((e) => e.issueId === id);
    expect(trail.map((e) => `${e.from}>${e.to}`)).toEqual([
      "->Pending Review",
      "Pending Review>Approved",
      "Reported>Assigned",
      "Assigned>In Progress",
      "In Progress>Resolved",
    ]);
    expect(trail.map((e) => e.actorId)).toEqual([
      "student-a",
      "admin-1",
      "admin-1",
      "auth-plumbing",
      "auth-plumbing",
    ]);
    // Timestamps are strictly increasing.
    const times = trail.map((e) => Date.parse(e.at));
    expect([...times].sort((a, b) => a - b)).toEqual(times);
  });

  it("does not record anything for an action that was refused", () => {
    const { app, id } = assignedComplaint();
    const before = app.audit.length;
    app.updateStatus(electrical, id, "In Progress");
    app.updateStatus(students.a, id, "Resolved", "x");
    app.assign(plumbing, id, "Electrical Maintenance");
    expect(app.audit.length).toBe(before);
  });
});

/* ============================================================================
 * Spam and safety through the workflow
 * ========================================================================= */

describe("spam suspicion in the workflow", () => {
  it("flags keyboard mashing but still delivers it to the admin queue", () => {
    const app = new ReferenceApp();
    const result = app.submit(students.a, {
      title: "asdfgh",
      description: "qwertyuiop zxcvbnm asdfghjkl",
      location: "somewhere",
    });
    if (!result.ok) throw new Error(result.reason);

    expect(result.row.ai.spam.suspicion).toMatch(/elevated|high/);
    expect(result.row.ai.spam.requiresAdminAttention).toBe(true);
    expect(result.row.ai.spam.autoReject).toBe(false);
    // Not rejected: still pending and visible to the admin.
    expect(result.row.verification).toBe("Pending Review");
    expect(app.list(admin).map((r) => r.id)).toContain(result.row.id);
  });

  it("is not visible to an authority even once flagged", () => {
    const app = new ReferenceApp();
    app.submit(students.a, { title: "asdfgh", description: "qwertyuiop zxcvbnm", location: "x" });
    expect(app.list(plumbing)).toHaveLength(0);
    expect(app.list(electrical)).toHaveLength(0);
  });

  it("flags a student filing the same complaint again", () => {
    const app = new ReferenceApp();
    app.submit(students.a, leak);
    const again = app.submit(students.a, leak);
    if (!again.ok) throw new Error(again.reason);
    expect(again.row.ai.spam.flags.map((f) => f.code)).toContain("REPEAT_SUBMISSION");
  });

  it("does not flag two different students reporting the same fault", () => {
    const app = new ReferenceApp();
    app.submit(students.a, leak);
    const other = app.submit(students.b, leak);
    if (!other.ok) throw new Error(other.reason);
    expect(other.row.ai.spam.flags.map((f) => f.code)).not.toContain("REPEAT_SUBMISSION");
  });
});

describe("safety through the workflow", () => {
  it("flags a hazard for review and keeps it that way until a human decides", () => {
    const app = new ReferenceApp();
    const s = app.submit(students.a, {
      title: "Exposed wire near AB1 corridor socket",
      description: "there is an exposed wire hanging from the switch board in the corridor, students touch it while passing",
      location: "AB1 Block, 2nd Floor, Corridor",
    });
    if (!s.ok) throw new Error(s.reason);
    expect(s.row.requiresSafetyReview).toBe(true);
    expect(s.row.priority).toBe("Critical");
    // The AI flagged it; it did not approve, assign or close it.
    expect(s.row.verification).toBe("Pending Review");
    expect(s.row.status).toBe("Reported");
  });

  it("does not let a spam-looking hazard report be treated as spam", () => {
    const app = new ReferenceApp();
    const s = app.submit(students.a, {
      title: "EXPOSED WIRE!!!",
      description: "exposed live wire asdfgh qwerty near the stairs, someone will get electric shock",
      location: "AB1 Block",
    });
    if (!s.ok) throw new Error(s.reason);
    expect(s.row.requiresSafetyReview).toBe(true);
    expect(s.row.ai.spam.requiresAdminAttention).toBe(false);
  });
});
