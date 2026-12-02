/**
 * Gemini provider.
 *
 * Implemented against the REST endpoint with `fetch` rather than an SDK, for
 * three reasons that all matter in a 12-hour build:
 *   - zero extra dependencies to install, audit or break the Vercel build;
 *   - it runs unchanged in the Node runtime and in tests;
 *   - the failure surface is small and entirely ours, so the timeout, retry
 *     and circuit-breaker behaviour is explicit instead of library-defined.
 *
 * The API key is read from the server-only environment and never leaves this
 * file. It is sent as a header, not a query parameter, so it cannot leak into
 * request logs or error URLs.
 */

import { LLM, readAiEnv } from "../config";
import { CircuitBreaker } from "./circuit-breaker";
import {
  buildClassificationPrompt,
  parseClassification,
  RESPONSE_SCHEMA,
  SYSTEM_INSTRUCTION,
  type LlmClassification,
} from "./prompt";
import type { LlmProvider, ProviderHealth } from "./provider";
import type { IssueInput } from "@/types/ai";

const API_BASE = "https://generativelanguage.googleapis.com/v1beta/models";

export class GeminiProvider implements LlmProvider {
  readonly name = "gemini";

  private readonly apiKey: string;
  private readonly model: string;
  private readonly breaker = new CircuitBreaker();
  private attempted = 0;
  private succeeded = 0;
  private failed = 0;
  private lastError: string | undefined;

  constructor(apiKey?: string, model?: string) {
    const env = readAiEnv();
    this.apiKey = apiKey ?? env.apiKey;
    this.model = model ?? env.model;
  }

  isAvailable(): boolean {
    return Boolean(this.apiKey) && this.breaker.allowRequest();
  }

  async classify(input: IssueInput): Promise<LlmClassification | null> {
    if (!this.apiKey) return null;
    if (!this.breaker.allowRequest()) {
      this.lastError = "circuit open";
      return null;
    }

    for (let attempt = 0; attempt <= LLM.maxRetries; attempt++) {
      this.attempted++;
      try {
        const text = await this.callModel(buildClassificationPrompt(input));
        const parsed = parseClassification(text);
        if (!parsed) {
          // A malformed or off-taxonomy answer counts as a failure: it tells us
          // the model is not usable right now.
          throw new Error("response failed taxonomy validation");
        }
        this.succeeded++;
        this.breaker.recordSuccess();
        return parsed;
      } catch (error) {
        this.failed++;
        this.lastError = error instanceof Error ? error.message : String(error);
        this.breaker.recordFailure();

        const retriable = attempt < LLM.maxRetries && this.isRetriable(error);
        if (!retriable) return null;
        await delay(LLM.retryBaseDelayMs * (attempt + 1) + Math.random() * 150);
      }
    }
    return null;
  }

  /** One HTTP call with a hard timeout. Returns the model's raw text. */
  private async callModel(prompt: string): Promise<string> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), LLM.timeoutMs);

    try {
      const response = await fetch(
        `${API_BASE}/${encodeURIComponent(this.model)}:generateContent`,
        {
          method: "POST",
          signal: controller.signal,
          headers: {
            "Content-Type": "application/json",
            // Header, not query string: keeps the key out of URLs and logs.
            "x-goog-api-key": this.apiKey,
          },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: SYSTEM_INSTRUCTION }] },
            contents: [{ role: "user", parts: [{ text: prompt }] }],
            generationConfig: {
              temperature: LLM.temperature,
              maxOutputTokens: LLM.maxOutputTokens,
              responseMimeType: "application/json",
              responseSchema: RESPONSE_SCHEMA,
            },
          }),
        },
      );

      if (!response.ok) {
        // Read a bounded amount of the body: enough to debug, not enough to
        // dump a provider error page into our logs.
        const detail = (await response.text().catch(() => "")).slice(0, 200);
        throw new HttpError(response.status, `gemini ${response.status}: ${detail}`);
      }

      const payload = (await response.json()) as GeminiResponse;
      const text = payload.candidates?.[0]?.content?.parts
        ?.map((part) => part.text ?? "")
        .join("")
        .trim();

      if (!text) throw new Error("empty response from model");
      return text;
    } finally {
      clearTimeout(timer);
    }
  }

  /** Retry transient faults only; a 400 or 403 will fail identically next time. */
  private isRetriable(error: unknown): boolean {
    if (error instanceof HttpError) {
      return error.status === 429 || error.status >= 500;
    }
    if (error instanceof Error) {
      return (
        error.name === "AbortError" ||
        error.message.includes("fetch failed") ||
        error.message.includes("network")
      );
    }
    return false;
  }

  health(): ProviderHealth {
    return {
      name: this.name,
      available: this.isAvailable(),
      circuit: this.breaker.snapshot(),
      calls: {
        attempted: this.attempted,
        succeeded: this.succeeded,
        failed: this.failed,
      },
      ...(this.lastError ? { lastError: this.lastError } : {}),
    };
  }

  /** Reset counters and the breaker - used by tests. */
  reset(): void {
    this.breaker.reset();
    this.attempted = 0;
    this.succeeded = 0;
    this.failed = 0;
    this.lastError = undefined;
  }
}

class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "HttpError";
  }
}

interface GeminiResponse {
  candidates?: Array<{
    content?: { parts?: Array<{ text?: string }> };
  }>;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
