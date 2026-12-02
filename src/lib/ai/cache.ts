/**
 * A tiny TTL + LRU cache for analysis results.
 *
 * During a demo the same report gets analysed repeatedly: the student portal
 * asks for live suggestions as the form is filled, then the server re-analyses
 * on submit, then the admin opens the issue. Caching on a content hash makes
 * every repeat instant and saves API quota, which matters when the whole team
 * is sharing one key.
 *
 * In-process only. On Vercel each lambda keeps its own copy, which is fine:
 * this is an optimisation, never a source of truth.
 */

export interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

export class TtlCache<T> {
  private readonly store = new Map<string, CacheEntry<T>>();

  constructor(
    private readonly maxEntries: number,
    private readonly ttlMs: number,
  ) {}

  get(key: string, now = Date.now()): T | undefined {
    const entry = this.store.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt <= now) {
      this.store.delete(key);
      return undefined;
    }
    // Refresh recency: delete and re-insert moves the key to the end of the
    // Map's insertion order, which is what makes the eviction below LRU.
    this.store.delete(key);
    this.store.set(key, entry);
    return entry.value;
  }

  set(key: string, value: T, now = Date.now()): void {
    if (this.store.has(key)) this.store.delete(key);
    this.store.set(key, { value, expiresAt: now + this.ttlMs });

    while (this.store.size > this.maxEntries) {
      const oldest = this.store.keys().next();
      if (oldest.done) break;
      this.store.delete(oldest.value);
    }
  }

  clear(): void {
    this.store.clear();
  }

  get size(): number {
    return this.store.size;
  }
}

/**
 * Stable 53-bit content hash (FNV-1a style, two interleaved accumulators).
 *
 * Not cryptographic and not meant to be - it only has to distinguish report
 * texts from each other within one process. Chosen over a crypto import so
 * this file stays usable in any runtime.
 */
export function hashKey(...parts: Array<string | number | null | undefined>): string {
  const text = parts.map((p) => String(p ?? "")).join("\u0001");
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}
