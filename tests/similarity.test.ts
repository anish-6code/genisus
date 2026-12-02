/**
 * Similarity engine tests.
 *
 * These are the foundations the duplicate detector stands on, so they are
 * tested directly rather than only through it. Several assertions here encode
 * bugs that the golden set actually caught - plural asset names, locations
 * that differ only by floor - so they would fail loudly if the normalisation
 * pipeline regressed.
 */

import { describe, expect, it } from "vitest";
import {
  dice,
  descriptionSimilarity,
  editSimilarity,
  jaccard,
  levenshtein,
  overlapCoefficient,
  titleSimilarity,
  tokenize,
  trigramSimilarity,
} from "@/lib/similarity/metrics";
import {
  basicNormalize,
  canonicalizeFloors,
  normalizeForSimilarity,
  stem,
} from "@/lib/similarity/normalize";
import { buildIndex, tfidfSimilarity, topSharedTerms } from "@/lib/similarity/tfidf";
import { locationBucket, locationSimilarity, parseLocation } from "@/lib/similarity/location";
import { assetOverlap, extractAssets, sharedAssets } from "@/lib/similarity/assets";

describe("normalisation", () => {
  it("lowercases and strips punctuation", () => {
    expect(basicNormalize("Water Cooler, LEAKING!!")).toBe("water cooler leaking");
  });

  it("turns hyphens into separators so AB-1 matches ab1", () => {
    expect(basicNormalize("AB-1")).toBe("ab 1");
  });

  it("corrects common campus typos", () => {
    expect(normalizeForSimilarity("the liberary wifii is nt wrkng")).toContain("library");
  });

  it("unifies floor spellings", () => {
    expect(canonicalizeFloors("2nd floor")).toBe("floor2");
    expect(canonicalizeFloors("second floor")).toBe("floor2");
    expect(canonicalizeFloors("floor 2")).toBe("floor2");
  });

  it("collapses location synonyms to one canonical form", () => {
    const a = normalizeForSimilarity("central library");
    const b = normalizeForSimilarity("main library");
    expect(a).toContain("library");
    expect(b).toContain("library");
  });

  it("collapses asset synonyms, including plurals", () => {
    expect(normalizeForSimilarity("the water cooler")).toContain("water dispenser");
    expect(normalizeForSimilarity("the taps are dry")).toContain("tap");
  });

  it("collapses fault synonyms to a canonical verb", () => {
    const a = normalizeForSimilarity("the bin is overflowing");
    const b = normalizeForSimilarity("the bin has not been collected");
    expect(a).toContain("overflowing");
    expect(b).toContain("overflowing");
  });

  it("keeps negations, which change the meaning of a complaint", () => {
    expect(tokenize("there is no water")).toContain("no");
  });

  it("drops filler words", () => {
    const tokens = tokenize("please kindly check the issue sir");
    expect(tokens).not.toContain("please");
    expect(tokens).not.toContain("the");
  });

  it("stems light suffixes without mangling short words", () => {
    expect(stem("leaking")).toBe("leak");
    expect(stem("class")).toBe("class");
    expect(stem("taps")).toBe("tap");
  });
});

describe("set metrics", () => {
  const a = new Set(["water", "cooler", "leak"]);
  const b = new Set(["water", "cooler", "leak"]);
  const c = new Set(["projector", "hdmi"]);

  it("scores identical sets at 1", () => {
    expect(jaccard(a, b)).toBe(1);
    expect(dice(a, b)).toBe(1);
    expect(overlapCoefficient(a, b)).toBe(1);
  });

  it("scores disjoint sets at 0", () => {
    expect(jaccard(a, c)).toBe(0);
    expect(dice(a, c)).toBe(0);
  });

  it("handles empty sets without dividing by zero", () => {
    expect(jaccard(new Set(), new Set())).toBe(0);
    expect(overlapCoefficient(new Set(), a)).toBe(0);
  });

  it("uses containment to handle a short report against a long one", () => {
    const short = new Set(["water", "leak"]);
    const long = new Set(["water", "leak", "library", "floor", "wet", "entrance"]);
    expect(overlapCoefficient(short, long)).toBe(1);
    // Jaccard would punish the length difference; that is why we blend them.
    expect(jaccard(short, long)).toBeLessThan(0.5);
  });
});

describe("edit distance", () => {
  it("measures single-character edits", () => {
    expect(levenshtein("tap", "tip")).toBe(1);
    expect(levenshtein("", "abc")).toBe(3);
    expect(levenshtein("same", "same")).toBe(0);
  });

  it("normalises to a 0..1 similarity", () => {
    expect(editSimilarity("tap", "tap")).toBe(1);
    expect(editSimilarity("", "")).toBe(0);
    expect(editSimilarity("leaking", "leeking")).toBeGreaterThan(0.8);
  });
});

describe("composite text similarity", () => {
  it("rates a typo'd title as highly similar", () => {
    expect(
      titleSimilarity("Water cooler leaking", "Water cooler leeking"),
    ).toBeGreaterThan(0.7);
  });

  it("rates unrelated titles as dissimilar", () => {
    expect(
      titleSimilarity("Water cooler leaking", "Wifi not working in library"),
    ).toBeLessThan(0.3);
  });

  it("is symmetric", () => {
    const a = "water dispenser leaking near library";
    const b = "leaking water cooler at the library entrance";
    expect(descriptionSimilarity(a, b)).toBeCloseTo(descriptionSimilarity(b, a), 5);
  });

  it("is tolerant of word order", () => {
    expect(
      descriptionSimilarity(
        "projector not working in room 204",
        "in room 204 the projector is not working",
      ),
    ).toBeGreaterThan(0.7);
  });

  it("keeps trigram similarity bounded", () => {
    const score = trigramSimilarity("abc", "xyz");
    expect(score).toBeGreaterThanOrEqual(0);
    expect(score).toBeLessThanOrEqual(1);
  });
});

describe("TF-IDF", () => {
  const corpus = [
    "projector not working in room 204",
    "fan not working in room 115",
    "tube light not working in lab",
    "oscilloscope calibration drifted in electronics lab",
  ];
  const index = buildIndex(corpus);

  it("down-weights boilerplate shared by every report", () => {
    // "not working" appears in three of four documents; "oscilloscope" in one.
    const boilerplate = index.idf.get(tokenize("working")[0] ?? "") ?? 0;
    const distinctive = index.idf.get(tokenize("oscilloscope")[0] ?? "") ?? 0;
    expect(distinctive).toBeGreaterThan(boilerplate);
  });

  it("scores two reports sharing only boilerplate as weakly similar", () => {
    const score = tfidfSimilarity(
      "projector not working in room 204",
      "fan not working in room 115",
      index,
    );
    expect(score).toBeLessThan(0.75);
  });

  it("scores reports sharing a distinctive term as similar", () => {
    const score = tfidfSimilarity(
      "oscilloscope not working in electronics lab",
      "oscilloscope calibration drifted in electronics lab",
      index,
    );
    expect(score).toBeGreaterThan(0.3);
  });

  it("reports the terms that drove the similarity", () => {
    const shared = topSharedTerms(
      "water dispenser leaking near library",
      "water dispenser leaking at library entrance",
      buildIndex(["water dispenser leaking near library", "wifi down in hostel"]),
    );
    expect(shared.length).toBeGreaterThan(0);
    expect(shared.join(" ")).toContain("water");
  });

  it("handles an empty corpus without throwing", () => {
    const empty = buildIndex([]);
    expect(tfidfSimilarity("a report", "another report", empty)).toBeGreaterThanOrEqual(0);
  });
});

describe("location parsing", () => {
  it("extracts block, floor and room", () => {
    const parsed = parseLocation("AB1 Block, 2nd Floor, Room 204");
    expect(parsed.building).toBe("ab1");
    expect(parsed.floor).toBe("2");
    expect(parsed.room).toBe("204");
  });

  it("infers the floor from a room number when unstated", () => {
    expect(parseLocation("AB2 Block Room 305").floor).toBe("3");
  });

  it("recognises named places", () => {
    expect(parseLocation("near the central library").place).toBe("library");
    expect(parseLocation("MBA Canteen").place).toBe("mba canteen");
  });

  it("prefers the most specific named place", () => {
    expect(parseLocation("mba canteen first floor").place).toBe("mba canteen");
  });

  it("buckets locations consistently for grouping", () => {
    expect(locationBucket("Main Library, Ground Floor")).toBe(
      locationBucket("central library 2nd floor"),
    );
  });
});

describe("location similarity", () => {
  it("scores the same room as a perfect match", () => {
    expect(locationSimilarity("AB1 Room 204", "ab1 block room 204")).toBe(1);
  });

  it("scores the same named place highly", () => {
    expect(
      locationSimilarity("Main Library Entrance", "central library ground floor"),
    ).toBeGreaterThan(0.8);
  });

  it("rejects different blocks outright", () => {
    expect(locationSimilarity("AB1 Block Room 204", "AB3 Block Room 105")).toBe(0);
  });

  it("rejects different named places outright", () => {
    expect(locationSimilarity("MBA Canteen", "IT Canteen")).toBe(0);
  });

  it("penalises a floor conflict within the same building", () => {
    const score = locationSimilarity("Girls Hostel 1st Floor", "Girls Hostel 3rd Floor");
    expect(score).toBeGreaterThan(0);
    expect(score).toBeLessThan(0.5);
  });

  it("scores different rooms in one block below the duplicate bar", () => {
    expect(locationSimilarity("AB1 Room 204", "AB1 Room 310")).toBeLessThan(0.5);
  });

  it("falls back to capped fuzzy matching for text it cannot parse", () => {
    // Neither string contains a known block, floor, room or named place, so
    // the structured ladder has nothing to compare and the fuzzy fallback is
    // capped - an unparsed location must never carry a duplicate decision.
    const score = locationSimilarity(
      "near the big neem tree behind the cycle stand",
      "beside the neem tree by the cycle stand",
    );
    expect(score).toBeGreaterThan(0);
    expect(score).toBeLessThanOrEqual(0.4);
  });

  it("matches a known named place even when phrased loosely", () => {
    // "workshop" is in the location vocabulary, so this is a structured match
    // rather than a fuzzy one, and scores accordingly.
    expect(
      locationSimilarity("behind the old workshop shed", "old workshop shed area"),
    ).toBeGreaterThan(0.8);
  });

  it("is symmetric", () => {
    const a = "AB1 Block, 2nd Floor";
    const b = "ab-1 second floor";
    expect(locationSimilarity(a, b)).toBe(locationSimilarity(b, a));
  });
});

describe("asset extraction", () => {
  it("finds the canonical asset behind a synonym", () => {
    expect(extractAssets("the water cooler is leaking")).toContain("water dispenser");
    expect(extractAssets("the ro unit is dirty")).toContain("water dispenser");
  });

  it("finds assets written in the plural", () => {
    expect(extractAssets("the taps are dry")).toContain("tap");
  });

  it("scores a shared asset at 1", () => {
    expect(
      assetOverlap("the water cooler is leaking", "the ro unit near the door leaks"),
    ).toBe(1);
  });

  it("scores conflicting assets near zero", () => {
    expect(
      assetOverlap("the projector is not working", "the ceiling fan is not working"),
    ).toBeLessThan(0.2);
  });

  it("stays neutral when one report names no recognisable asset", () => {
    expect(assetOverlap("the projector is not working", "something is wrong here")).toBe(0.5);
  });

  it("lists the assets both reports mention", () => {
    expect(
      sharedAssets("water cooler and the tap are leaking", "the tap near the cooler drips"),
    ).toContain("tap");
  });
});
