/**
 * POST /api/ai/priority
 *
 * Explainable priority recommendation with the full six-factor breakdown.
 */

import { handlePriority } from "@/lib/ai/http/handlers";

// The AI module uses Node APIs (fetch with AbortController, process.env) and
// must stay server-side so the API key is never bundled for the browser.
export const runtime = "nodejs";
// Suggestions depend on live data; never serve a cached response.
export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  return handlePriority(request);
}
