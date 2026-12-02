/**
 * A small circuit breaker for the language-model call.
 *
 * Why this exists: during a live demo the worst outcome is not "the AI was
 * unavailable" - the rule engine covers that in under a millisecond. The worst
 * outcome is every single submission waiting six seconds for a timeout because
 * the API key expired or the venue wifi dropped. After a few consecutive
 * failures we stop trying, answer instantly from rules, and retry one probe a
 * minute later.
 */

import { LLM } from "../config";

export type CircuitState = "closed" | "open" | "half-open";

export class CircuitBreaker {
  private failures = 0;
  private openedAt = 0;
  private readonly threshold: number;
  private readonly resetMs: number;

  // Explicitly typed as `number`: the config object is `as const`, so inferring
  // from the defaults would give these parameters literal types (3 and 60000)
  // and reject any other value - including the small ones the tests use.
  constructor(
    threshold: number = LLM.circuitFailureThreshold,
    resetMs: number = LLM.circuitResetMs,
  ) {
    this.threshold = threshold;
    this.resetMs = resetMs;
  }

  state(now = Date.now()): CircuitState {
    if (this.failures < this.threshold) return "closed";
    // Enough time has passed: allow a single probe request through.
    if (now - this.openedAt >= this.resetMs) return "half-open";
    return "open";
  }

  /** False when the call should be skipped entirely. */
  allowRequest(now = Date.now()): boolean {
    return this.state(now) !== "open";
  }

  recordSuccess(): void {
    this.failures = 0;
    this.openedAt = 0;
  }

  recordFailure(now = Date.now()): void {
    this.failures += 1;
    if (this.failures >= this.threshold) this.openedAt = now;
  }

  /** Diagnostics for the health endpoint. */
  snapshot(now = Date.now()) {
    return {
      state: this.state(now),
      failures: this.failures,
      msUntilRetry:
        this.state(now) === "open"
          ? Math.max(0, this.resetMs - (now - this.openedAt))
          : 0,
    };
  }

  reset(): void {
    this.failures = 0;
    this.openedAt = 0;
  }
}
