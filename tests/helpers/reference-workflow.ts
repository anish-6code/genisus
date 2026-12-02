/**
 * An in-memory reference implementation of the CampusFix workflow.
 *
 * It is NOT the product backend - Member 3 owns that. It exists so the test
 * suite can drive the complete journey (student -> AI -> admin -> authority ->
 * student) through the real AI module and the real permission rules, with no
 * database, and so Member 3 has a small readable model of the intended
 * behaviour to compare their API routes against.
 *
 * Conventions that mirror what the real API should do:
 *   - Every mutation goes through `workflow/rules`; nothing here decides
 *     permissions on its own.
 *   - A complaint the caller may not view is reported as 404, exactly like a
 *     complaint that does not exist, so the API does not confirm that someone
 *     else's complaint is there.
 *   - Every state change appends to an audit log with the actor and a comment.
 *   - The AI result is stored beside the human decision, never instead of it.
 */

import { analyzeIssueSync } from "@/lib/ai/analyze";
import {
  canAssign,
  canRespondToClarification,
  canUpdateStatus,
  canVerify,
  canViewComplaint,
  type Actor,
  type VerificationDecision,
  type VerificationStatus,
} from "@/lib/workflow/rules";
import type {
  AnalysisScores,
  Department,
  ExistingIssue,
  IssueAnalysis,
  IssueCategory,
  IssuePriority,
  IssueStatus,
  SpamAssessment,
} from "@/types/ai";

export interface Row {
  id: string;
  reporterId: string;
  title: string;
  description: string;
  location: string;
  category: IssueCategory;
  priority: IssuePriority;
  department: Department | null;
  verification: VerificationStatus;
  status: IssueStatus;
  duplicateOf: string | null;
  requiresSafetyReview: boolean;
  resolutionNote: string | null;
  reportedAt: string;
  resolvedAt: string | null;
  ai: {
    suggestedCategory: IssueCategory;
    suggestedPriority: IssuePriority;
    suggestedDepartment: Department;
    riskScore: number;
    scores: AnalysisScores;
    spam: SpamAssessment;
    summary: string;
  };
}

export interface Relationship {
  id: string;
  issueId: string;
  relatedIssueId: string;
  score: number;
  verdict: string;
  reviewStatus: "pending" | "confirmed" | "rejected";
  doNotAutoMerge: boolean;
}

export interface AuditEntry {
  issueId: string;
  actorId: string;
  from: string;
  to: string;
  comment: string;
  at: string;
}

export type Result<T = object> =
  | ({ ok: true } & T)
  | { ok: false; status: 401 | 403 | 404 | 409 | 422; reason: string };

export class ReferenceApp {
  readonly rows = new Map<string, Row>();
  readonly relationships: Relationship[] = [];
  readonly audit: AuditEntry[] = [];
  private seq = 0;
  private tick = 0;
  private readonly baseTime: number;

  constructor(baseTime = Date.parse("2026-10-10T09:00:00.000Z")) {
    this.baseTime = baseTime;
  }

  /** A deterministic clock that advances one minute per call. */
  now(): Date {
    return new Date(this.baseTime + this.tick++ * 60_000);
  }

  private log(issueId: string, actor: Actor, from: string, to: string, comment: string) {
    this.audit.push({
      issueId,
      actorId: actor.userId,
      from,
      to,
      comment,
      at: this.now().toISOString(),
    });
  }

  private existingForAi(): ExistingIssue[] {
    return [...this.rows.values()].map((r) => ({
      id: r.id,
      title: r.title,
      description: r.description,
      location: r.location,
      category: r.category,
      status: r.status,
      priority: r.priority,
      reportedAt: r.reportedAt,
      duplicateOf: r.duplicateOf,
      reporterId: r.reporterId,
    }));
  }

  /* -- Student dashboard ---------------------------------------------------- */

  submit(
    actor: Actor,
    input: { title: string; description: string; location: string; category?: IssueCategory },
  ): Result<{ row: Row; analysis: IssueAnalysis }> {
    if (!actor.userId) return { ok: false, status: 401, reason: "Sign in to submit." };
    if (actor.role !== "student") {
      return { ok: false, status: 403, reason: "Only students submit complaints." };
    }
    if (!input.title?.trim() || !input.description?.trim()) {
      return { ok: false, status: 422, reason: "Title and description are required." };
    }

    const at = this.now();
    const id = `issue-${++this.seq}`;
    const analysis = analyzeIssueSync(
      {
        id,
        title: input.title,
        description: input.description,
        location: input.location,
        category: input.category ?? null,
        reportedAt: at.toISOString(),
        reporterId: actor.userId,
      },
      { existingIssues: this.existingForAi(), now: at },
    );

    const row: Row = {
      id,
      reporterId: actor.userId,
      title: input.title,
      description: input.description,
      location: input.location,
      category: input.category ?? analysis.category.category,
      priority: analysis.priority.priority,
      department: null, // only an admin assigns
      verification: "Pending Review", // only an admin verifies
      status: "Reported",
      duplicateOf: null, // only an admin confirms a link
      requiresSafetyReview: analysis.priority.requiresHumanReview,
      resolutionNote: null,
      reportedAt: at.toISOString(),
      resolvedAt: null,
      ai: {
        suggestedCategory: analysis.category.category,
        suggestedPriority: analysis.priority.priority,
        suggestedDepartment: analysis.department.department,
        riskScore: analysis.priority.score,
        scores: analysis.scores,
        spam: analysis.spam,
        summary: analysis.summary,
      },
    };
    this.rows.set(id, row);

    for (const m of analysis.duplicates.matches.filter((x) => x.verdict !== "weak_match")) {
      this.relationships.push({
        id: `rel-${this.relationships.length + 1}`,
        issueId: id,
        relatedIssueId: m.issueId,
        score: m.score,
        verdict: m.verdict,
        reviewStatus: "pending",
        doNotAutoMerge: m.doNotAutoMerge,
      });
    }

    this.log(id, actor, "-", "Pending Review", "Complaint submitted.");
    return { ok: true, row, analysis };
  }

  respond(actor: Actor, id: string, patch: { description: string }): Result<{ row: Row }> {
    const row = this.rows.get(id);
    if (!row || !canViewComplaint(actor, row).allowed) return notFound();
    const decision = canRespondToClarification(actor, row);
    if (!decision.allowed) return { ok: false, status: 403, reason: decision.reason };

    row.description = patch.description;
    row.verification = "Pending Review"; // back into the admin's queue
    this.log(id, actor, "Clarification Requested", "Pending Review", "Reporter responded.");
    return { ok: true, row };
  }

  /* -- Shared reads --------------------------------------------------------- */

  list(actor: Actor): Row[] {
    return [...this.rows.values()].filter((r) => canViewComplaint(actor, r).allowed);
  }

  get(actor: Actor, id: string): Result<{ row: Row }> {
    const row = this.rows.get(id);
    // A forbidden complaint looks exactly like a missing one.
    if (!row || !canViewComplaint(actor, row).allowed) return notFound();
    return { ok: true, row };
  }

  /* -- Admin dashboard ------------------------------------------------------ */

  verify(
    actor: Actor,
    id: string,
    decision: VerificationDecision,
    note?: string,
  ): Result<{ row: Row }> {
    const row = this.rows.get(id);
    if (!row || !canViewComplaint(actor, row).allowed) return notFound();
    const verdict = canVerify(actor, row, decision, note);
    if (!verdict.allowed) {
      return { ok: false, status: actor.role === "admin" ? 409 : 403, reason: verdict.reason };
    }
    const from = row.verification;
    row.verification = decision;
    this.log(id, actor, from, decision, note ?? "Approved.");
    return { ok: true, row };
  }

  assign(actor: Actor, id: string, department: Department): Result<{ row: Row }> {
    const row = this.rows.get(id);
    if (!row || !canViewComplaint(actor, row).allowed) return notFound();
    const verdict = canAssign(actor, row, department);
    if (!verdict.allowed) {
      return { ok: false, status: actor.role === "admin" ? 409 : 403, reason: verdict.reason };
    }
    row.department = department;
    row.status = "Assigned";
    this.log(id, actor, "Reported", "Assigned", `Assigned to ${department}.`);
    return { ok: true, row };
  }

  decideDuplicate(
    actor: Actor,
    relationshipId: string,
    decision: "confirmed" | "rejected",
  ): Result<{ relationship: Relationship }> {
    if (actor.role !== "admin") {
      return { ok: false, status: 403, reason: "Only an admin can decide on a duplicate." };
    }
    const rel = this.relationships.find((r) => r.id === relationshipId);
    if (!rel) return notFound();
    rel.reviewStatus = decision;
    if (decision === "confirmed") {
      // Linked, never deleted: both rows stay.
      const child = this.rows.get(rel.issueId);
      if (child) child.duplicateOf = rel.relatedIssueId;
      this.log(rel.issueId, actor, "-", "-", `Linked as duplicate of ${rel.relatedIssueId}.`);
    }
    return { ok: true, relationship: rel };
  }

  /* -- Authority dashboard -------------------------------------------------- */

  updateStatus(
    actor: Actor,
    id: string,
    next: IssueStatus,
    resolutionNote?: string,
  ): Result<{ row: Row }> {
    const row = this.rows.get(id);
    if (!row || !canViewComplaint(actor, row).allowed) return notFound();
    const verdict = canUpdateStatus(actor, row, next, resolutionNote);
    if (!verdict.allowed) {
      return { ok: false, status: actor.role === "authority" ? 409 : 403, reason: verdict.reason };
    }
    const from = row.status;
    row.status = next;
    if (next === "Resolved") {
      row.resolutionNote = resolutionNote ?? null;
      row.resolvedAt = this.now().toISOString();
    }
    this.log(id, actor, from, next, resolutionNote ?? `Moved to ${next}.`);
    return { ok: true, row };
  }
}

function notFound(): { ok: false; status: 404; reason: string } {
  return { ok: false, status: 404, reason: "Complaint not found." };
}

/** Handy actors for tests. */
export const students = {
  a: { userId: "student-a", role: "student" } as Actor,
  b: { userId: "student-b", role: "student" } as Actor,
};
export const admin: Actor = { userId: "admin-1", role: "admin" };
export const plumbing: Actor = {
  userId: "auth-plumbing",
  role: "authority",
  department: "Plumbing and Water Supply",
};
export const electrical: Actor = {
  userId: "auth-electrical",
  role: "authority",
  department: "Electrical Maintenance",
};
