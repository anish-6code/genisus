/**
 * Asset extraction - the signal that makes duplicate detection feel smart.
 *
 * Generic text similarity treats "the fan in room 204 is not working" and
 * "the projector in room 204 is not working" as near-identical: they share
 * every word but one. An administrator would never confuse them, because the
 * *thing that is broken* is different.
 *
 * So we pull the canonical physical asset out of each report and compare those
 * sets separately. Shared asset plus shared location is close to a certainty;
 * different assets in the same place is close to a certainty of the opposite.
 */

import { ASSET_SYNONYMS } from "@/lib/ai/taxonomy";
import { clamp01, overlapCoefficient } from "./metrics";
import { normalizeForSimilarity } from "./normalize";

/**
 * Canonical asset names mentioned anywhere in the text.
 *
 * Input is run through `normalizeForSimilarity`, which already collapses
 * synonyms to their canonical key, so here we only have to look for the keys
 * themselves - plus the keys' own multi-word spellings, which survive
 * normalisation unchanged.
 */
export function extractAssets(text: string): Set<string> {
  const normalized = normalizeForSimilarity(text);
  const found = new Set<string>();

  for (const canonical of Object.keys(ASSET_SYNONYMS)) {
    const pattern = new RegExp(`\\b${canonical.replace(/\s/g, "\\s")}\\b`);
    if (pattern.test(normalized)) found.add(canonical);
  }
  return found;
}

/**
 * How much two reports agree about which object is broken, 0..1.
 *
 * Returns a neutral 0.5 when either report names no recognisable asset: we
 * genuinely do not know, and a 0 there would wrongly suppress real duplicates
 * written in vague language ("the thing near the library is broken again").
 */
export function assetOverlap(a: string, b: string): number {
  const assetsA = extractAssets(a);
  const assetsB = extractAssets(b);

  if (assetsA.size === 0 || assetsB.size === 0) return 0.5;

  const overlap = overlapCoefficient(assetsA, assetsB);

  // Both reports named assets and none coincided: strong evidence of two
  // different problems, so push below the neutral point rather than to zero.
  if (overlap === 0) return 0.08;

  return clamp01(overlap);
}

/** The canonical assets both reports mention - shown in the review UI. */
export function sharedAssets(a: string, b: string): string[] {
  const assetsA = extractAssets(a);
  const assetsB = extractAssets(b);
  return [...assetsA].filter((asset) => assetsB.has(asset));
}
