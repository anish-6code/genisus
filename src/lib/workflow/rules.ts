/**
 * CampusFix workflow rules: who may do what to a complaint, and when.
 *
 * This is the executable specification the test suite checks the three
 * dashboards against. It is plain data and pure functions, with no database,
 * so the same rules can be (a) read as documentation, (b) imported by Member 3
 * to enforce in the API routes, and (c) mirrored in the Postgres RLS policies
 * and compared line by line. Member 3 owns enforcement; this file exists so
 * "what should happen" is written down once instead of living in four heads.
 *
 * The workflow it encodes:
 *
 *   Student submits          verification: Pending Review, status: Reported
 *        |
 *   Admin reviews            Approved | Rejected | Clarification Requested
 *        |  (Approved only)
 *   Admin assigns            department set, status: Assigned
 *        |
 *   Authority works it       Assigned -> In Progress -> Resolved (+ note)
 *
 * Invariants worth reading twice:
 *   - Nothing here is reachable by the AI. There is no AI actor; suggestions
 *     are inputs a human may read, never a role that can act.
 *   - An authority's department comes from the Actor (the server-side
 *     profile). It is never a parameter the caller can supply.
 *   - Status only moves forward, one step at a time, and Resolved is terminal.
 */

import type { Department, IssueStatus } from "@/types/ai";
import { DEPARTMENTS } from "@/types/ai";

export const USER_ROLES = ["student", "admin", "authority"] as const;
export type WorkflowRole = (typeof USER_ROLES)[number];

export const VERIFICATION_STATUSES = [
  "Pending Review",
  "Approved",
  "Rejected",
  "Clarification Requested",
] as const;
export type VerificationStatus = (typeof VERIFICATION_STATUSES)[number];

/** The decisions an admin can make on a pending complaint. */
export type VerificationDecision = Exclude<VerificationStatus, "Pending Review">;

export interface Actor {
  userId: string;
  role: WorkflowRole;
  /** Authorities only. Comes from the server-side profile, never the request. */
  department?: Department | null;
}

/** The slice of a complaint the rules need. */
export interface ComplaintState {
  reporterId: string;
  verification: VerificationStatus;
  status: IssueStatus;
  department: Department | null;
}

export interface Decision {
  allowed: boolean;
  /** Always set, so a denial can be shown to the user and asserted in tests. */
  reason: string;
}

const allow = (reason: string): Decision => ({ allowed: true, reason });
const deny = (reason: string): Decision => ({ allowed: false, reason });

/** Work-progress transitions. Only an authority may perform them. */
export const STATUS_TRANSITIONS: Record<IssueStatus, IssueStatus[]> = {
  Reported: ["Assigned"], // by the admin's assignment, not a free status edit
  Assigned: ["In Progress"],
  "In Progress": ["Resolved"],
  Resolved: [], // terminal
};

/** Verification can only be decided from these states. */
const VERIFIABLE: VerificationStatus[] = ["Pending Review", "Clarification Requested"];

/** Decisions that must carry an explanation the reporter can read. */
const NOTE_REQUIRED: VerificationDecision[] = ["Rejected", "Clarification Requested"];

function isKnownActor(actor: Actor): boolean {
  return (USER_ROLES as readonly string[]).includes(actor.role) && Boolean(actor.userId);
}

/* ----------------------------------------------------------------------------
 * Viewing
 * ------------------------------------------------------------------------- */

/**
 * Student: their own complaints. Admin: everything awaiting or past review.
 * Authority: only complaints that are approved AND assigned to their own
 * department - an unapproved or other-department complaint does not exist as
 * far as an authority is concerned.
 */
export function canViewComplaint(actor: Actor, c: ComplaintState): Decision {
  if (!isKnownActor(actor)) return deny("Unknown or unauthenticated actor.");

  switch (actor.role) {
    case "student":
      return c.reporterId === actor.userId
        ? allow("Reporters can see their own complaints.")
        : deny("Students can only see their own complaints.");
    case "admin":
      return allow("Admins can see all complaints.");
    case "authority":
      if (!actor.department) return deny("This authority account has no department.");
      if (c.verification !== "Approved") {
        return deny("Authorities only see complaints an admin has approved.");
      }
      return c.department === actor.department
        ? allow("Approved complaint assigned to this authority's department.")
        : deny("This complaint is assigned to a different department.");
  }
}

/* ----------------------------------------------------------------------------
 * Student edits
 * ------------------------------------------------------------------------- */

/** A student may only amend their own complaint after an admin asks for clarification. */
export function canRespondToClarification(actor: Actor, c: ComplaintState): Decision {
  if (!isKnownActor(actor)) return deny("Unknown or unauthenticated actor.");
  if (actor.role !== "student") return deny("Only the reporting student can respond.");
  if (c.reporterId !== actor.userId) return deny("Students can only edit their own complaints.");
  if (c.verification !== "Clarification Requested") {
    return deny("A complaint can only be edited while clarification is requested.");
  }
  return allow("Admin requested clarification from this reporter.");
}

/* ----------------------------------------------------------------------------
 * Admin: verify and assign
 * ------------------------------------------------------------------------- */

export function canVerify(
  actor: Actor,
  c: ComplaintState,
  next: VerificationDecision,
  note?: string,
): Decision {
  if (!isKnownActor(actor)) return deny("Unknown or unauthenticated actor.");
  if (actor.role !== "admin") return deny("Only an admin can verify complaints.");
  if (!VERIFIABLE.includes(c.verification)) {
    return deny(`A complaint that is already ${c.verification} cannot be re-verified.`);
  }
  if (NOTE_REQUIRED.includes(next) && !note?.trim()) {
    return deny(`A note is required when the decision is "${next}".`);
  }
  return allow(`Admin decision: ${next}.`);
}

export function canAssign(actor: Actor, c: ComplaintState, department: Department): Decision {
  if (!isKnownActor(actor)) return deny("Unknown or unauthenticated actor.");
  if (actor.role !== "admin") return deny("Only an admin can assign a department.");
  if (!(DEPARTMENTS as readonly string[]).includes(department)) {
    return deny("That is not a recognised department.");
  }
  if (c.verification !== "Approved") {
    return deny("Only approved complaints can be assigned to a department.");
  }
  if (c.status !== "Reported" && c.status !== "Assigned") {
    return deny("Work has already started; the complaint can no longer be reassigned.");
  }
  return allow(`Admin assigns the complaint to ${department}.`);
}

/* ----------------------------------------------------------------------------
 * Authority: progress the work
 * ------------------------------------------------------------------------- */

export function canUpdateStatus(
  actor: Actor,
  c: ComplaintState,
  next: IssueStatus,
  resolutionNote?: string,
): Decision {
  if (!isKnownActor(actor)) return deny("Unknown or unauthenticated actor.");
  if (actor.role !== "authority") {
    return deny("Only the assigned authority can update work status.");
  }
  if (!actor.department) return deny("This authority account has no department.");
  if (c.verification !== "Approved") return deny("The complaint has not been approved.");
  if (c.department !== actor.department) {
    return deny("This complaint belongs to a different department.");
  }
  if (!STATUS_TRANSITIONS[c.status].includes(next)) {
    return deny(
      c.status === "Resolved"
        ? "Resolved is final and cannot be changed."
        : `Status cannot move from ${c.status} to ${next}; it advances one step at a time.`,
    );
  }
  // "Reported -> Assigned" is the admin's assignment, never a status edit.
  if (c.status === "Reported") return deny("Only an admin assignment moves a complaint to Assigned.");
  if (next === "Resolved" && !resolutionNote?.trim()) {
    return deny("A resolution note is required to mark a complaint Resolved.");
  }
  return allow(`Authority moves the complaint to ${next}.`);
}

/** A department can never be changed by an authority, whatever else they send. */
export function canChangeDepartment(actor: Actor): Decision {
  return actor.role === "admin" && isKnownActor(actor)
    ? allow("Admins can reassign departments (subject to canAssign).")
    : deny("Only an admin can change a complaint's department.");
}
