/**
 * POST /api/ai/insights
 *
 * Recurring-issue analytics: hotspots, resolution times, department backlog
 * and aging alerts. Restricted to staff roles.
 */

import { handleInsights } from "@/lib/ai/http/handlers";

// The AI module uses Node APIs (fetch with AbortController, process.env) and
// must stay server-side so the API key is never bundled for the browser.
export const runtime = "nodejs";
// Suggestions depend on live data; never serve a cached response.
export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  return handleInsights(request);
}
