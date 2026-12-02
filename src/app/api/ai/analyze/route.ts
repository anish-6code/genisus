/**
 * POST /api/ai/analyze
 *
 * The primary AI endpoint: returns category, priority, department and possible
 * duplicates for one report in a single round trip.
 *
 * The logic lives in `@/lib/ai/http/handlers` so it can be unit-tested with a
 * plain `Request` object. This file only binds it to the App Router.
 */

import { handleAnalyze } from "@/lib/ai/http/handlers";

// The AI module uses Node APIs (fetch with AbortController, process.env) and
// must stay server-side so the API key is never bundled for the browser.
export const runtime = "nodejs";
// Suggestions depend on live data; never serve a cached response.
export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  return handleAnalyze(request);
}
