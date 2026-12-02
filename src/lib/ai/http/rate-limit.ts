/**
 * Per-caller rate limiting for the AI routes.
 *
 * The AI endpoints are the only ones that cost money per call, and the student
 * portal calls them as the user types. Without a limit, one stuck retry loop
 * in the frontend drains the shared API key mid-demo. A fixed-window counter is
 * enough here and costs nothing.
 *
 * In-process only, so on Vercel the effective limit is per lambda instance.
 * That is an accepted trade-off for a hackathon prototype: it stops runaway
 * clients, which is the actual risk, without adding a Redis dependency.
 */

import { API_LIMITS } from "../config";

interface Window {
  count: number;
  resetAt: number;
}

const windows = new Map<string, Window>();

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  /** Seconds until the window resets - sent as Retry-After on a 429. */
  retryAfterSeconds: number;
  limit: number;
}

/**
 * Consume one unit of the caller's budget.
 *
 * Also opportunistically evicts expired windows so the map cannot grow without
 * bound on a long-lived instance.
 */
export function checkRateLimit(
  key: string,
  now = Date.now(),
  limit = API_LIMITS.rateLimitRequests,
  windowMs = API_LIMITS.rateLimitWindowMs,
): RateLimitResult {
  if (windows.size > 500) {
    for (const [k, w] of windows) if (w.resetAt <= now) windows.delete(k);
  }

  const existing = windows.get(key);

  if (!existing || existing.resetAt <= now) {
    windows.set(key, { count: 1, resetAt: now + windowMs });
    return {
      allowed: true,
      remaining: limit - 1,
      retryAfterSeconds: 0,
      limit,
    };
  }

  existing.count += 1;
  const allowed = existing.count <= limit;

  return {
    allowed,
    remaining: Math.max(0, limit - existing.count),
    retryAfterSeconds: allowed
      ? 0
      : Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
    limit,
  };
}

/**
 * Identify the caller.
 *
 * Prefers the authenticated user id, so one signed-in student on a shared
 * campus NAT cannot exhaust everyone else's budget. Falls back to the proxy
 * IP header, then to a single shared bucket, which still bounds total spend.
 */
export function callerKey(request: Request, userId?: string | null): string {
  if (userId) return `user:${userId}`;
  const forwarded = request.headers.get("x-forwarded-for");
  const ip = forwarded?.split(",")[0]?.trim() || request.headers.get("x-real-ip");
  return ip ? `ip:${ip}` : "anonymous";
}

/** Test helper: drop all windows. */
export function resetRateLimits(): void {
  windows.clear();
}
