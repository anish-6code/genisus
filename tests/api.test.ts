/**
 * API route tests.
 *
 * The handlers take a standard `Request` and return a standard `Response`, so
 * these drive the real HTTP layer - validation, auth, rate limiting, status
 * codes and error shapes - without a Next.js server or any mocking.
 *
 * Member 1 and Member 2 can read this file as the contract: it shows exactly
 * what to POST and exactly what comes back, including every error case.
 */

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  handleAnalyze,
  handleCategorize,
  handleDuplicates,
  handleHealth,
  handleInsights,
  handlePriority,
} from "@/lib/ai/http/handlers";
import { resetRateLimits } from "@/lib/ai/http/rate-limit";
import { resetAuthResolver, setAuthResolver } from "@/lib/ai/http/auth-adapter";
import { setProvider } from "@/lib/ai/analyze";
import { NullProvider } from "@/lib/ai/providers/provider";
import { API_LIMITS } from "@/lib/ai/config";

const NOW_ISO = "2026-10-10T12:00:00.000Z";

function post(url: string, body: unknown, headers: Record<string, string> = {}): Request {
  return new Request(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

const validIssue = {
  title: "Water dispenser leaking near main library",
  description:
    "the water cooler outside the main library entrance is leaking continuously and the floor is wet",
  location: "Main Library, Ground Floor",
  reportedAt: NOW_ISO,
};

const existingIssue = {
  id: "11111111-1111-4111-8111-111111111111",
  title: "Leaking water cooler at library entrance",
  description: "water leaking from the drinking water unit near the library door",
  location: "Main Library Entrance",
  category: "Plumbing",
  status: "Reported",
  reportedAt: "2026-10-10T09:00:00.000Z",
};

beforeEach(() => {
  resetRateLimits();
  setProvider(new NullProvider());
  // Default to a signed-in student; individual tests override this.
  setAuthResolver(async () => ({
    userId: "student-1",
    role: "student",
    authenticated: true,
  }));
});

afterEach(() => {
  resetAuthResolver();
  resetRateLimits();
  setProvider(null);
});

describe("POST /api/ai/analyze", () => {
  it("returns a full analysis", async () => {
    const response = await handleAnalyze(
      post("http://localhost/api/ai/analyze", {
        issue: validIssue,
        existingIssues: [existingIssue],
      }),
    );
    expect(response.status).toBe(200);

    const body = (await response.json()) as any;
    expect(body.analysis.category.category).toBe("Plumbing");
    expect(body.analysis.department.department).toBe("Plumbing and Water Supply");
    expect(body.analysis.duplicates.best.verdict).toBe("likely_duplicate");
    expect(body.analysis.priority.factors).toHaveLength(6);
    expect(typeof body.analysis.summary).toBe("string");
  });

  it("works with no existing issues supplied", async () => {
    const response = await handleAnalyze(
      post("http://localhost/api/ai/analyze", { issue: validIssue }),
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as any;
    expect(body.analysis.duplicates.matches).toHaveLength(0);
  });

  it("never caches AI responses at the edge", async () => {
    const response = await handleAnalyze(
      post("http://localhost/api/ai/analyze", { issue: validIssue }),
    );
    expect(response.headers.get("Cache-Control")).toBe("no-store");
  });

  it("rejects a GET", async () => {
    const response = await handleAnalyze(
      new Request("http://localhost/api/ai/analyze", { method: "GET" }),
    );
    expect(response.status).toBe(405);
    expect(response.headers.get("Allow")).toBe("POST");
  });

  it("rejects malformed JSON with 400", async () => {
    const response = await handleAnalyze(
      new Request("http://localhost/api/ai/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{not json",
      }),
    );
    expect(response.status).toBe(400);
    expect((await response.json()).error).toBe("invalid_json");
  });

  it("rejects a missing title with field-level errors", async () => {
    const response = await handleAnalyze(
      post("http://localhost/api/ai/analyze", {
        issue: { description: "something is leaking here", location: "Library" },
      }),
    );
    expect(response.status).toBe(422);
    const body = (await response.json()) as any;
    expect(body.error).toBe("validation_failed");
    expect(body.fields["issue.title"]).toBeDefined();
  });

  it("rejects a too-short description", async () => {
    const response = await handleAnalyze(
      post("http://localhost/api/ai/analyze", {
        issue: { ...validIssue, description: "x" },
      }),
    );
    expect(response.status).toBe(422);
  });

  it("rejects an over-long description", async () => {
    const response = await handleAnalyze(
      post("http://localhost/api/ai/analyze", {
        issue: { ...validIssue, description: "x".repeat(API_LIMITS.maxDescriptionChars + 1) },
      }),
    );
    expect(response.status).toBe(422);
  });

  it("rejects a category outside the taxonomy", async () => {
    const response = await handleAnalyze(
      post("http://localhost/api/ai/analyze", {
        issue: { ...validIssue, category: "Teleportation" },
      }),
    );
    expect(response.status).toBe(422);
  });

  it("rejects more candidate issues than the configured ceiling", async () => {
    const tooMany = Array.from({ length: API_LIMITS.maxCandidateIssues + 1 }, (_, i) => ({
      ...existingIssue,
      id: `11111111-1111-4111-8111-${String(i).padStart(12, "0")}`,
    }));
    const response = await handleAnalyze(
      post("http://localhost/api/ai/analyze", {
        issue: validIssue,
        existingIssues: tooMany,
      }),
    );
    expect(response.status).toBe(422);
  });

  it("rejects an oversized body before parsing it", async () => {
    const response = await handleAnalyze(
      new Request("http://localhost/api/ai/analyze", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "content-length": String(API_LIMITS.maxBodyBytes + 1),
        },
        body: JSON.stringify({ issue: validIssue }),
      }),
    );
    expect(response.status).toBe(413);
  });
});

describe("authentication", () => {
  it("returns 401 for an anonymous caller when auth is required", async () => {
    resetAuthResolver(); // back to anonymous
    const response = await handleAnalyze(
      post("http://localhost/api/ai/analyze", { issue: validIssue }),
    );
    expect(response.status).toBe(401);
    expect((await response.json()).error).toBe("unauthenticated");
  });

  it("allows a signed-in student", async () => {
    const response = await handleCategorize(
      post("http://localhost/api/ai/categorize", { issue: validIssue }),
    );
    expect(response.status).toBe(200);
  });

  it("treats a thrown auth error as anonymous rather than crashing", async () => {
    setAuthResolver(async () => {
      throw new Error("supabase unreachable");
    });
    const response = await handleAnalyze(
      post("http://localhost/api/ai/analyze", { issue: validIssue }),
    );
    expect(response.status).toBe(401);
  });

  it("keeps campus-wide insights away from students", async () => {
    const response = await handleInsights(
      post("http://localhost/api/ai/insights", { issues: [] }),
    );
    expect(response.status).toBe(403);
    expect((await response.json()).error).toBe("forbidden");
  });

  it("allows insights for an admin", async () => {
    setAuthResolver(async () => ({
      userId: "admin-1",
      role: "admin",
      authenticated: true,
    }));
    const response = await handleInsights(
      post("http://localhost/api/ai/insights", { issues: [] }),
    );
    expect(response.status).toBe(200);
  });

  it("keeps campus-wide insights away from authorities", async () => {
    // An authority only sees approved complaints for its own department; the
    // insights payload covers every complaint on campus, so it must be refused.
    setAuthResolver(async () => ({
      userId: "authority-1",
      role: "authority",
      department: "Plumbing and Water Supply",
      authenticated: true,
    }));
    const response = await handleInsights(
      post("http://localhost/api/ai/insights", { issues: [] }),
    );
    expect(response.status).toBe(403);
  });

  it("still lets an authority use the per-complaint suggestion routes", async () => {
    setAuthResolver(async () => ({
      userId: "authority-1",
      role: "authority",
      department: "Plumbing and Water Supply",
      authenticated: true,
    }));
    const response = await handlePriority(
      post("http://localhost/api/ai/priority", { issue: validIssue }),
    );
    expect(response.status).toBe(200);
  });
});

describe("rate limiting", () => {
  it("returns 429 with Retry-After once the budget is spent", async () => {
    let last: Response | null = null;
    for (let i = 0; i < API_LIMITS.rateLimitRequests + 1; i++) {
      last = await handleCategorize(
        post("http://localhost/api/ai/categorize", { issue: validIssue }),
      );
    }
    expect(last!.status).toBe(429);
    expect(last!.headers.get("Retry-After")).toBeTruthy();
    expect((await last!.json()).error).toBe("rate_limited");
  });

  it("reports the remaining budget on every response", async () => {
    const response = await handleCategorize(
      post("http://localhost/api/ai/categorize", { issue: validIssue }),
    );
    expect(response.headers.get("X-RateLimit-Limit")).toBe(
      String(API_LIMITS.rateLimitRequests),
    );
    expect(Number(response.headers.get("X-RateLimit-Remaining"))).toBe(
      API_LIMITS.rateLimitRequests - 1,
    );
  });

  it("budgets each signed-in user separately", async () => {
    for (let i = 0; i < API_LIMITS.rateLimitRequests; i++) {
      await handleCategorize(post("http://localhost/api/ai/categorize", { issue: validIssue }));
    }
    // A different user must not inherit the exhausted budget.
    setAuthResolver(async () => ({
      userId: "student-2",
      role: "student",
      authenticated: true,
    }));
    const response = await handleCategorize(
      post("http://localhost/api/ai/categorize", { issue: validIssue }),
    );
    expect(response.status).toBe(200);
  });
});

describe("POST /api/ai/categorize", () => {
  it("returns category, priority and department without a duplicate search", async () => {
    const response = await handleCategorize(
      post("http://localhost/api/ai/categorize", { issue: validIssue }),
    );
    const body = (await response.json()) as any;
    expect(body.category.category).toBe("Plumbing");
    expect(body.priority.priority).toBeDefined();
    expect(body.department.department).toBe("Plumbing and Water Supply");
    expect(body.duplicates).toBeUndefined();
  });
});

describe("POST /api/ai/duplicates", () => {
  it("returns ranked matches with signal breakdowns", async () => {
    const response = await handleDuplicates(
      post("http://localhost/api/ai/duplicates", {
        issue: validIssue,
        existingIssues: [existingIssue],
      }),
    );
    const body = (await response.json()) as any;
    expect(body.duplicates.matches).toHaveLength(1);
    expect(body.duplicates.matches[0].signals.locationMatch).toBeGreaterThan(0.5);
    expect(body.duplicates.matches[0].requiresConfirmation).toBe(true);
  });

  it("honours maxMatches", async () => {
    const many = Array.from({ length: 6 }, (_, i) => ({
      ...existingIssue,
      id: `11111111-1111-4111-8111-${String(i).padStart(12, "0")}`,
    }));
    const response = await handleDuplicates(
      post("http://localhost/api/ai/duplicates", {
        issue: validIssue,
        existingIssues: many,
        maxMatches: 2,
      }),
    );
    const body = (await response.json()) as any;
    expect(body.duplicates.matches).toHaveLength(2);
  });
});

describe("POST /api/ai/priority", () => {
  it("returns the explainable factor breakdown", async () => {
    const response = await handlePriority(
      post("http://localhost/api/ai/priority", { issue: validIssue }),
    );
    const body = (await response.json()) as any;
    expect(body.priority.factors).toHaveLength(6);
    expect(body.priority.reasons.length).toBeGreaterThan(0);
    expect(typeof body.priority.score).toBe("number");
  });

  it("flags a safety-critical report", async () => {
    const response = await handlePriority(
      post("http://localhost/api/ai/priority", {
        issue: {
          ...validIssue,
          title: "Exposed wire in AB1 corridor",
          description: "an exposed live wire is hanging in the corridor where students walk",
        },
      }),
    );
    const body = (await response.json()) as any;
    expect(body.priority.requiresHumanReview).toBe(true);
  });
});

describe("GET /api/ai/health", () => {
  it("reports the operating mode", async () => {
    const response = await handleHealth(
      new Request("http://localhost/api/ai/health", { method: "GET" }),
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as any;
    expect(body.ok).toBe(true);
    expect(["hybrid", "rules-only"]).toContain(body.mode);
    expect(typeof body.version).toBe("string");
  });

  it("never leaks the API key or any part of it", async () => {
    const response = await handleHealth(
      new Request("http://localhost/api/ai/health", { method: "GET" }),
    );
    const text = await response.text();
    expect(text).not.toMatch(/AIza/);
    expect(text.toLowerCase()).not.toContain("apikey");
    expect(text.toLowerCase()).not.toContain("secret");
  });
});
