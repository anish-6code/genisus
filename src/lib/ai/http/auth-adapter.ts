/**
 * The seam between the AI routes and Member 3's Supabase authentication.
 *
 * Why an adapter instead of importing Supabase directly:
 *
 * The AI module has to be buildable and testable on hour three, when Member 3
 * is still writing the schema. Importing `@/lib/supabase/server` now would
 * couple my routes to a file that does not exist yet and block both of us.
 *
 * So the routes depend on this interface. It ships with a safe default that
 * treats every caller as anonymous, and Member 3 replaces one function body
 * (see INTEGRATION_CHANGES.md, change B3) to wire in the real session. Nothing
 * else in the AI module changes, and the swap is a two-line diff.
 *
 * The default is deliberately *not* "trust the caller": with
 * AI_REQUIRE_AUTH unset, an anonymous caller is still rate limited, still
 * size limited, and still cannot reach any write path - the AI routes are
 * read-only by construction.
 */

import type { Department } from "@/types/ai";

/**
 * The three dashboard roles. An `authority` is a maintenance-department
 * account: it only ever sees approved complaints assigned to its own
 * department, so its department is part of who it is (see `department`).
 */
export type UserRole = "student" | "admin" | "authority";

export interface AuthContext {
  userId: string | null;
  role: UserRole | null;
  /**
   * The authority's department, read from the server-side profile - never from
   * the request body. An authority must not be able to widen its access by
   * editing a request, so nothing client-supplied may populate this.
   */
  department?: Department | null;
  /** True when a real, verified session was found. */
  authenticated: boolean;
}

export const ANONYMOUS: AuthContext = {
  userId: null,
  role: null,
  authenticated: false,
};

/** The function shape Member 3 provides. */
export type AuthResolver = (request: Request) => Promise<AuthContext>;

let resolver: AuthResolver = async () => ANONYMOUS;

/**
 * Register the real session resolver.
 *
 * Member 3 calls this once from the app's server bootstrap, or replaces the
 * default above directly - either works. Keeping it injectable means the tests
 * can simulate a student, a faculty member and an admin without a database.
 */
export function setAuthResolver(next: AuthResolver): void {
  resolver = next;
}

/** Resolve the caller. Never throws: an auth fault becomes "anonymous". */
export async function resolveAuth(request: Request): Promise<AuthContext> {
  try {
    return await resolver(request);
  } catch {
    return ANONYMOUS;
  }
}

/** Reset to the anonymous default - used between tests. */
export function resetAuthResolver(): void {
  resolver = async () => ANONYMOUS;
}

/**
 * Whether this caller may use the AI suggestion routes.
 *
 * Any signed-in role may: students need suggestions while reporting and
 * admins while reviewing. The distinction that matters is drawn elsewhere -
 * only admins may *act* on a suggestion, and that check lives in Member 3's
 * verification and assignment routes, because this module never writes.
 */
export function canUseAiSuggestions(auth: AuthContext): boolean {
  return auth.authenticated;
}

/**
 * Whether this caller may read campus-wide analytics.
 *
 * Admin only. The insights payload is built from every complaint on campus,
 * including ones an authority is not allowed to see (unapproved, or assigned
 * to another department), so authorities and students are refused.
 */
export function canReadInsights(auth: AuthContext): boolean {
  return auth.authenticated && auth.role === "admin";
}
