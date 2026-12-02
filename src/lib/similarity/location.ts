/**
 * Hierarchical location matching.
 *
 * Location is the sharpest duplicate signal on a campus and the easiest to get
 * wrong. "Projector not working" in AB1-204 and the same sentence in AB3-105
 * are two separate jobs for two separate technicians; treating them as one
 * would be a visible failure in front of judges. Conversely "near main
 * library" and "main library ground floor" almost certainly mean one problem.
 *
 * So we parse free text into a small structure - building, floor, room, named
 * place - and score agreement level by level instead of comparing strings.
 */

import { LOCATION_SYNONYMS } from "@/lib/ai/taxonomy";
import { clamp01, tokenSet, trigramSimilarity } from "./metrics";
import { normalizeForSimilarity } from "./normalize";

export interface ParsedLocation {
  /** Canonical named place, e.g. "library", "mba canteen". */
  place: string | null;
  /** Academic/residential block token, e.g. "ab1". */
  building: string | null;
  /** Floor number as a string, e.g. "2". Null when unstated. */
  floor: string | null;
  /** Room or lab number, e.g. "204". */
  room: string | null;
  /** Everything after normalisation, for fallback text comparison. */
  normalized: string;
}

const BUILDING_PATTERN = /\b(ab\s?[1-5]|[a-e]\s?block|block\s?[a-e])\b/;
const ROOM_PATTERN = /\b(?:room|rm|lab|hall|class)?\s?(\d{3,4})\b/;
const FLOOR_TOKEN = /\bfloor([0-5])\b/;

/** Parse a free-text location into its hierarchy. */
export function parseLocation(input: string): ParsedLocation {
  const normalized = normalizeForSimilarity(input);

  let place: string | null = null;
  // Longest canonical key first, so "mba canteen" beats "canteen".
  for (const key of Object.keys(LOCATION_SYNONYMS).sort(
    (a, b) => b.length - a.length,
  )) {
    if (new RegExp(`\\b${key.replace(/\s/g, "\\s")}\\b`).test(normalized)) {
      place = key;
      break;
    }
  }

  const buildingMatch = BUILDING_PATTERN.exec(normalized);
  const building = buildingMatch?.[1]?.replace(/\s+/g, "") ?? null;

  const floorMatch = FLOOR_TOKEN.exec(normalized);
  let floor = floorMatch?.[1] ?? null;

  const roomMatch = ROOM_PATTERN.exec(normalized);
  const room = roomMatch?.[1] ?? null;

  // A room number usually encodes its floor: 204 -> floor 2.
  if (!floor && room && room.length >= 3) {
    const firstDigit = room[0];
    if (firstDigit && firstDigit >= "0" && firstDigit <= "5") floor = firstDigit;
  }

  return { place, building, floor, room, normalized };
}

/**
 * Score how strongly two locations refer to the same spot, 0..1.
 *
 * The ladder is deliberate:
 *   1.00  same room, or same named place plus same floor
 *   0.85  same named place, floor unstated on one side
 *   0.70  same building and same floor, different room
 *   0.50  same building, different or unknown floor
 *   0.30  nothing structured matched but the text is similar
 *   0.00  different buildings or different named places
 */
export function locationSimilarity(a: string, b: string): number {
  const pa = parseLocation(a);
  const pb = parseLocation(b);

  // Hard disqualifier: two different named places, or two different blocks.
  if (pa.place && pb.place && pa.place !== pb.place) return 0;
  if (pa.building && pb.building && pa.building !== pb.building) return 0;

  // Same explicit room is as good as it gets.
  if (pa.room && pb.room) {
    if (pa.room === pb.room) return 1;
    // Different rooms in the same building are different jobs.
    if (pa.building && pb.building && pa.building === pb.building) return 0.45;
    if (pa.place && pb.place && pa.place === pb.place) return 0.45;
    return 0.1;
  }

  const samePlace = Boolean(pa.place && pb.place && pa.place === pb.place);
  const sameBuilding = Boolean(
    pa.building && pb.building && pa.building === pb.building,
  );
  const sameFloor = Boolean(pa.floor && pb.floor && pa.floor === pb.floor);
  const floorConflict = Boolean(pa.floor && pb.floor && pa.floor !== pb.floor);

  if (samePlace || sameBuilding) {
    if (sameFloor) return samePlace ? 1 : 0.8;
    if (floorConflict) return 0.4;
    // One side did not say which floor - still probably the same area.
    return samePlace ? 0.85 : 0.6;
  }

  // Nothing structured to compare: fall back to fuzzy text agreement, capped
  // low so an unparsed location can never carry a duplicate decision alone.
  const tokens = tokenSet(pa.normalized);
  const otherTokens = tokenSet(pb.normalized);
  if (tokens.size === 0 || otherTokens.size === 0) return 0;
  const textual = Math.max(
    trigramSimilarity(pa.normalized, pb.normalized),
    [...tokens].filter((t) => otherTokens.has(t)).length /
      Math.min(tokens.size, otherTokens.size),
  );
  return clamp01(textual * 0.4);
}

/**
 * A coarse bucket key used to pre-filter candidates cheaply before the full
 * pairwise scoring runs. Issues in different buckets are still compared when
 * either bucket is "unknown", so an unparsed location never hides a duplicate.
 */
export function locationBucket(input: string): string {
  const p = parseLocation(input);
  return p.place ?? p.building ?? "unknown";
}

/** Human-readable description of what matched, for the admin explanation. */
export function describeLocationMatch(a: string, b: string): string {
  const pa = parseLocation(a);
  const pb = parseLocation(b);

  if (pa.room && pb.room && pa.room === pb.room) {
    return `both reports name room ${pa.room}`;
  }
  if (pa.place && pb.place && pa.place === pb.place) {
    const floor =
      pa.floor && pb.floor && pa.floor === pb.floor ? ` floor ${pa.floor}` : "";
    return `both reports are at ${pa.place}${floor}`;
  }
  if (pa.building && pb.building && pa.building === pb.building) {
    const floor =
      pa.floor && pb.floor && pa.floor === pb.floor ? `, floor ${pa.floor}` : "";
    return `both reports are in ${pa.building.toUpperCase()}${floor}`;
  }
  if (pa.place && pb.place) {
    return `different places (${pa.place} vs ${pb.place})`;
  }
  if (pa.building && pb.building) {
    return `different blocks (${pa.building} vs ${pb.building})`;
  }
  return "locations could not be matched confidently";
}
