/**
 * The language-model boundary.
 *
 * Everything above this file is pure, deterministic TypeScript. Everything
 * network-shaped lives below it. That split is deliberate: it means the whole
 * AI module is unit-testable without mocking HTTP, and swapping Gemini for
 * another provider touches exactly one file.
 */

import type { IssueInput } from "@/types/ai";
import type { LlmClassification } from "./prompt";

export interface LlmProvider {
  /** Short identifier used in logs and the health endpoint. */
  readonly name: string;
  /** False when no key is configured - callers skip straight to rules. */
  isAvailable(): boolean;
  /**
   * Classify one report. Resolves to null on any failure (timeout, bad key,
   * malformed JSON, off-taxonomy answer). It must never throw: a provider
   * fault is a degraded feature, not a failed request.
   */
  classify(input: IssueInput): Promise<LlmClassification | null>;
  /** Optional embeddings for semantic duplicate scoring. */
  embed?(texts: string[]): Promise<number[][] | null>;
  /** Diagnostics for /api/ai/health. */
  health(): ProviderHealth;
}

export interface ProviderHealth {
  name: string;
  available: boolean;
  circuit: { state: string; failures: number; msUntilRetry: number };
  calls: { attempted: number; succeeded: number; failed: number };
  lastError?: string;
}

/** Cosine similarity for embedding vectors. */
export function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < len; i++) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    dot += x * y;
    na += x * x;
    nb += y * y;
  }
  if (na === 0 || nb === 0) return 0;
  const sim = dot / (Math.sqrt(na) * Math.sqrt(nb));
  return sim < 0 ? 0 : sim > 1 ? 1 : sim;
}

/**
 * A provider that is never available.
 *
 * Used when no API key is configured and by every test, so the suite runs
 * offline and deterministically. Its existence is the reason "AI unavailable"
 * is a supported state rather than an error path.
 */
export class NullProvider implements LlmProvider {
  readonly name = "none";

  isAvailable(): boolean {
    return false;
  }

  async classify(): Promise<null> {
    return null;
  }

  health(): ProviderHealth {
    return {
      name: this.name,
      available: false,
      circuit: { state: "closed", failures: 0, msUntilRetry: 0 },
      calls: { attempted: 0, succeeded: 0, failed: 0 },
    };
  }
}
