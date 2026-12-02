/**
 * Framework-agnostic handlers for the AI endpoints.
 *
 * These take a standard `Request` and return a standard `Response`, which the
 * Next.js App Router supports natively. The benefit is that the entire HTTP
 * layer is testable with `new Request(...)` in Vitest - no Next server, no
 * mocking, no `next/server` import - while each route file under
 * `app/api/ai/` stays a two-line re-export.
 *
 * Every handler follows the same order: rate limit, auth, parse, validate,
 * compute, respond. Errors are returned in one shape so Member 1 and Member 2
 * write one error branch, not five.
 */

import { AI_MODULE_VERSION, API_LIMITS, isLlmEnabled, readAiEnv } from "../config";
import { analyzeIssue, getProvider } from "../analyze";
import { categorizeWithRules, reconcileCategory, scoreWithRules } from "../categorize";
import { suggestDepartment } from "../department";
import { findDuplicates } from "../duplicates";
import { assessFrequency } from "../frequency";
import { deriveScores } from "../scores";
import { assessSpam } from "../spam";
import { buildInsights } from "../insights";
import { recommendPriority } from "../priority";
import {
  canReadInsights,
  canUseAiSuggestions,
  resolveAuth,
  type AuthContext,
} from "./auth-adapter";
import { callerKey, checkRateLimit } from "./rate-limit";
import {
  analyzeRequestSchema,
  categorizeRequestSchema,
  duplicatesRequestSchema,
  formatZodError,
  insightsRequestSchema,
  priorityRequestSchema,
} from "./validation";
import type { ExistingIssue, InsightsIssueRow, IssueInput } from "@/types/ai";
import { z } from "zod";

/* ----------------------------------------------------------------------------
 * Response helpers
 * ------------------------------------------------------------------------- */

export interface ApiError {
  error: string;
  message: string;
  /** Field-level messages, present on validation failures. */
  fields?: Record<string, string>;
}

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      // AI suggestions are derived from live data and must never be edge-cached.
      "Cache-Control": "no-store",
      ...headers,
    },
  });
}

function fail(
  status: number,
  error: string,
  message: string,
  extra: Partial<ApiError> = {},
  headers: Record<string, string> = {},
): Response {
  return json({ error, message, ...extra } satisfies ApiError, status, headers);
}

/* ----------------------------------------------------------------------------
 * Shared pre-flight
 * ------------------------------------------------------------------------- */

interface Preflight {
  auth: AuthContext;
  body: unknown;
  headers: Record<string, string>;
}

/**
 * Rate limit, authenticate and parse the body.
 *
 * Returns a `Response` when the request must be rejected, so each handler can
 * early-return it. This keeps the guard order identical across endpoints -
 * the kind of thing that silently drifts when it is copy-pasted five times.
 */
async function preflight(
  request: Request,
  options: { requireInsightsRole?: boolean } = {},
): Promise<Preflight | Response> {
  if (request.method !== "POST") {
    return fail(405, "method_not_allowed", "Use POST for this endpoint.", {}, { Allow: "POST" });
  }

  const auth = await resolveAuth(request);
  const limit = checkRateLimit(callerKey(request, auth.userId));
  const headers = {
    "X-RateLimit-Limit": String(limit.limit),
    "X-RateLimit-Remaining": String(limit.remaining),
  };

  if (!limit.allowed) {
    return fail(
      429,
      "rate_limited",
      "Too many AI requests. Please wait a moment and try again.",
      {},
      { ...headers, "Retry-After": String(limit.retryAfterSeconds) },
    );
  }

  const { requireAuth } = readAiEnv();
  if (requireAuth && !canUseAiSuggestions(auth)) {
    return fail(401, "unauthenticated", "Sign in to use AI suggestions.", {}, headers);
  }
  if (options.requireInsightsRole && requireAuth && !canReadInsights(auth)) {
    return fail(
      403,
      "forbidden",
      "Campus-wide analytics are available to staff accounts only.",
      {},
      headers,
    );
  }

  // Bound the body before reading it into memory.
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(declared) && declared > API_LIMITS.maxBodyBytes) {
    return fail(413, "payload_too_large", "Request body is too large.", {}, headers);
  }

  let body: unknown;
  try {
    const text = await request.text();
    if (text.length > API_LIMITS.maxBodyBytes) {
      return fail(413, "payload_too_large", "Request body is too large.", {}, headers);
    }
    body = text.length === 0 ? {} : JSON.parse(text);
  } catch {
    return fail(400, "invalid_json", "Request body is not valid JSON.", {}, headers);
  }

  return { auth, body, headers };
}

/** Validate with a Zod schema, returning a 422 response on failure. */
function validate<T extends z.ZodTypeAny>(
  schema: T,
  body: unknown,
  headers: Record<string, string>,
): z.infer<T> | Response {
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return fail(
      422,
      "validation_failed",
      "Some fields are missing or invalid.",
      { fields: formatZodError(parsed.error) },
      headers,
    );
  }
  return parsed.data;
}

function isResponse(value: unknown): value is Response {
  return value instanceof Response;
}

/** Zod gives us defaults; this re-types the validated rows for the engines. */
function toExistingIssues(rows: Array<Record<string, unknown>>): ExistingIssue[] {
  return rows as unknown as ExistingIssue[];
}

/* ----------------------------------------------------------------------------
 * POST /api/ai/analyze
 * ------------------------------------------------------------------------- */

/**
 * The endpoint Member 1 and Member 3 should use by default: one round trip
 * returns category, priority, department and duplicate candidates.
 */
export async function handleAnalyze(request: Request): Promise<Response> {
  const pre = await preflight(request);
  if (isResponse(pre)) return pre;

  const data = validate(analyzeRequestSchema, pre.body, pre.headers);
  if (isResponse(data)) return data;

  try {
    const analysis = await analyzeIssue(data.issue as IssueInput, {
      existingIssues: toExistingIssues(data.existingIssues),
      useLlm: data.useLlm,
    });
    return json({ analysis }, 200, pre.headers);
  } catch (error) {
    return serverError(error, pre.headers);
  }
}

/* ----------------------------------------------------------------------------
 * POST /api/ai/categorize
 * ------------------------------------------------------------------------- */

/**
 * Category, priority and department only - no duplicate search.
 *
 * This is the call the reporting form makes while the student is still typing:
 * it needs no candidate list, so the client does not have to ship open issues
 * over the wire on every keystroke.
 */
export async function handleCategorize(request: Request): Promise<Response> {
  const pre = await preflight(request);
  if (isResponse(pre)) return pre;

  const data = validate(categorizeRequestSchema, pre.body, pre.headers);
  if (isResponse(data)) return data;

  const issue = data.issue as IssueInput;

  try {
    const ruleResult = scoreWithRules(issue);
    const rules = categorizeWithRules(issue);

    const provider = getProvider();
    const wantLlm = data.useLlm !== false && provider.isAvailable();
    const llm = wantLlm ? await provider.classify(issue).catch(() => null) : null;

    const category = reconcileCategory(
      rules,
      ruleResult.margin,
      llm
        ? { category: llm.category, confidence: llm.confidence, rationale: llm.rationale }
        : null,
      wantLlm && !llm,
    );

    const priority = recommendPriority(
      { ...issue, category: category.category },
      {
        engine: llm ? "hybrid" : wantLlm ? "llm-unavailable" : "rules",
        llmUrgencyHint: llm
          ? { urgency: llm.urgency, rationale: llm.safetyNote || llm.rationale }
          : null,
      },
    );

    const department = suggestDepartment(issue, category.category, {
      engine: llm?.department ? "hybrid" : "rules",
      llmDepartment: llm?.department ?? null,
    });

    // No candidate list here, so frequency is 0 by construction and the spam
    // check sees content signals only. /analyze has the full picture.
    const scores = deriveScores(
      priority,
      assessFrequency(issue, category.category, []),
    );
    const spam = assessSpam(issue, {
      hasCampusVocabulary: category.category !== "Other",
      safetyValue: scores.safetyRisk.score / 100,
    });

    return json(
      {
        category,
        priority,
        department,
        scores,
        spam,
        meta: {
          engine: llm ? "hybrid" : wantLlm ? "llm-unavailable" : "rules",
          version: AI_MODULE_VERSION,
        },
      },
      200,
      pre.headers,
    );
  } catch (error) {
    return serverError(error, pre.headers);
  }
}

/* ----------------------------------------------------------------------------
 * POST /api/ai/duplicates
 * ------------------------------------------------------------------------- */

/** Duplicate candidates for one report. Pure CPU, never calls the model. */
export async function handleDuplicates(request: Request): Promise<Response> {
  const pre = await preflight(request);
  if (isResponse(pre)) return pre;

  const data = validate(duplicatesRequestSchema, pre.body, pre.headers);
  if (isResponse(data)) return data;

  try {
    const report = findDuplicates(
      data.issue as IssueInput,
      toExistingIssues(data.existingIssues),
      data.maxMatches ? { maxMatches: data.maxMatches } : {},
    );
    return json({ duplicates: report }, 200, pre.headers);
  } catch (error) {
    return serverError(error, pre.headers);
  }
}

/* ----------------------------------------------------------------------------
 * POST /api/ai/priority
 * ------------------------------------------------------------------------- */

/**
 * Priority recommendation with the full factor breakdown.
 *
 * Member 2 calls this when an admin opens the "why this priority?" panel, and
 * when re-scoring an aged issue whose time-elapsed factor has grown.
 */
export async function handlePriority(request: Request): Promise<Response> {
  const pre = await preflight(request);
  if (isResponse(pre)) return pre;

  const data = validate(priorityRequestSchema, pre.body, pre.headers);
  if (isResponse(data)) return data;

  try {
    const priority = recommendPriority(data.issue as IssueInput, {
      history: toExistingIssues(data.history),
    });
    return json({ priority }, 200, pre.headers);
  } catch (error) {
    return serverError(error, pre.headers);
  }
}

/* ----------------------------------------------------------------------------
 * POST /api/ai/insights
 * ------------------------------------------------------------------------- */

/** Recurring-issue analytics for the admin dashboard. Staff roles only. */
export async function handleInsights(request: Request): Promise<Response> {
  const pre = await preflight(request, { requireInsightsRole: true });
  if (isResponse(pre)) return pre;

  const data = validate(insightsRequestSchema, pre.body, pre.headers);
  if (isResponse(data)) return data;

  try {
    const insights = buildInsights(data.issues as unknown as InsightsIssueRow[]);
    return json({ insights }, 200, pre.headers);
  } catch (error) {
    return serverError(error, pre.headers);
  }
}

/* ----------------------------------------------------------------------------
 * GET /api/ai/health
 * ------------------------------------------------------------------------- */

/**
 * Is the AI layer up, and if not, why?
 *
 * Worth its own endpoint: five minutes before the demo this answers "is the
 * key loaded, is the circuit open, are we on rules?" without reading logs.
 * It deliberately reports only booleans and counters - never the key, never
 * its length or prefix.
 */
export async function handleHealth(_request: Request): Promise<Response> {
  const provider = getProvider();
  return json({
    ok: true,
    version: AI_MODULE_VERSION,
    llmConfigured: isLlmEnabled(),
    provider: provider.health(),
    mode: isLlmEnabled() ? "hybrid" : "rules-only",
    note: isLlmEnabled()
      ? "Rule engines run first; the language model refines the result."
      : "No AI key configured. All features are running on the rule engines.",
  });
}

/* ----------------------------------------------------------------------------
 * Errors
 * ------------------------------------------------------------------------- */

/**
 * Unexpected failure.
 *
 * The message is logged server-side and never returned, because an exception
 * string can leak internals. The client gets a stable code it can branch on.
 */
function serverError(error: unknown, headers: Record<string, string>): Response {
  const message = error instanceof Error ? error.message : String(error);
  console.error("[campusfix-ai] unhandled error:", message);
  return fail(
    500,
    "ai_failed",
    "The suggestion engine could not process this request. The report can still be submitted without AI suggestions.",
    {},
    headers,
  );
}
