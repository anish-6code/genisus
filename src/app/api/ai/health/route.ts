/**
 * GET /api/ai/health
 *
 * Reports whether the language model is configured and reachable, and whether
 * the circuit breaker has fallen back to rules. Useful immediately before a
 * demo. Never returns the API key or any part of it.
 */

import { handleHealth } from "@/lib/ai/http/handlers";

// The AI module uses Node APIs (fetch with AbortController, process.env) and
// must stay server-side so the API key is never bundled for the browser.
export const runtime = "nodejs";
// Suggestions depend on live data; never serve a cached response.
export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
  return handleHealth(request);
}
