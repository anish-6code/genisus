/**
 * POST /api/ai/categorize
 *
 * Category, priority and department for one report, without a duplicate
 * search. This is the call the reporting form makes while the student types.
 */

import { handleCategorize } from "@/lib/ai/http/handlers";

// The AI module uses Node APIs (fetch with AbortController, process.env) and
// must stay server-side so the API key is never bundled for the browser.
export const runtime = "nodejs";
// Suggestions depend on live data; never serve a cached response.
export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  return handleCategorize(request);
}
