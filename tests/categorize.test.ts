/**
 * Categorization tests.
 *
 * Run with the LLM disabled (see tests/setup), so every assertion here is
 * about the deterministic rule engine. That is the point: the fallback path
 * must be good enough to demo on its own.
 */

import { describe, expect, it } from "vitest";
import {
  categorizeWithRules,
  reconcileCategory,
  ruleConfidence,
  scoreWithRules,
} from "@/lib/ai/categorize";
import { CATEGORIZATION } from "@/lib/ai/config";
import { GOLDEN_ISSUES } from "./fixtures/golden-issues";
import type { IssueInput } from "@/types/ai";

const issue = (over: Partial<IssueInput> = {}): IssueInput => ({
  title: "Tube light not working",
  description: "the tube light in the classroom is not working since yesterday",
  location: "AB1 Block, Room 204",
  ...over,
});

describe("rule-based categorization", () => {
  it("classifies a clear electrical fault", () => {
    const result = categorizeWithRules(issue());
    expect(result.category).toBe("Electrical");
    expect(result.confidence).toBeGreaterThan(0.6);
    expect(result.engine).toBe("rules");
  });

  it("classifies the PS 9 demo scenario as Plumbing", () => {
    const result = categorizeWithRules(
      issue({
        title: "Water dispenser leaking near main library",
        description:
          "the water cooler outside the main library entrance is leaking continuously and the floor is wet",
        location: "Main Library, Ground Floor",
      }),
    );
    expect(result.category).toBe("Plumbing");
    expect(result.confidence).toBeGreaterThan(0.7);
  });

  it("recognises connectivity complaints", () => {
    const result = categorizeWithRules(
      issue({
        title: "Wifi not working in library",
        description: "not able to connect to the wi-fi on the second floor",
        location: "Main Library, 2nd Floor",
      }),
    );
    expect(result.category).toBe("Internet and Connectivity");
  });

  it("falls back to Other on a content-free report instead of guessing", () => {
    const result = categorizeWithRules(
      issue({
        title: "Please check this",
        description: "something is not proper here, kindly look into it",
        location: "Main Canteen",
      }),
    );
    expect(result.category).toBe("Other");
    expect(result.confidence).toBeLessThan(CATEGORIZATION.reviewThreshold);
    expect(result.reasons.map((r) => r.code)).toContain("NO_STRONG_SIGNAL");
  });

  it("explains itself with evidence drawn from the report", () => {
    const result = categorizeWithRules(
      issue({
        title: "Projector not working in AB1 204",
        description: "the projector does not turn on, class could not be taken",
      }),
    );
    const reason = result.reasons.find((r) => r.code === "LEXICON_MATCH");
    expect(reason).toBeDefined();
    expect(reason!.evidence).toContain("projector");
    expect(reason!.message).toContain("Classroom Equipment");
  });

  it("weights the title more heavily than the description", () => {
    const titleDriven = scoreWithRules(
      issue({
        title: "Projector not working",
        description: "the room was hot and the fan was also there",
      }),
    );
    expect(titleDriven.winner.category).toBe("Classroom Equipment");
  });

  it("does not let repetition dominate a precise report", () => {
    const ranty = scoreWithRules(
      issue({
        title: "Water water water",
        description: "water water water water water water water water water",
      }),
    );
    const precise = scoreWithRules(
      issue({
        title: "Projector not working in room 204",
        description: "the projector lamp is dead and the hdmi shows no signal",
      }),
    );
    // Sub-linear term frequency should keep the rant from out-scoring a clear report.
    expect(precise.winner.score).toBeGreaterThan(ranty.winner.score * 0.8);
  });

  it("uses location as a prior only when the text already supports it", () => {
    // A networking complaint in a washroom must stay networking.
    const result = categorizeWithRules(
      issue({
        title: "Wifi not working",
        description: "no wi-fi signal here at all",
        location: "AB2 Block Washroom",
      }),
    );
    expect(result.category).toBe("Internet and Connectivity");
  });

  it("flags a close second category when the report spans two areas", () => {
    const result = categorizeWithRules(
      issue({
        title: "Washroom tap broken and floor dirty",
        description:
          "the tap in the washroom is broken and the floor is always wet and dirty, nobody cleans it",
        location: "AB3 Block, 2nd Floor Washroom",
      }),
    );
    expect(["Plumbing", "Cleanliness and Hygiene"]).toContain(result.category);
    expect(result.alternatives.length).toBeGreaterThan(0);
  });

  it("never returns a category outside the PS 9 taxonomy", () => {
    const allowed = new Set([
      "Electrical",
      "Plumbing",
      "Classroom Equipment",
      "Infrastructure",
      "Cleanliness and Hygiene",
      "Internet and Connectivity",
      "Other",
    ]);
    for (const golden of GOLDEN_ISSUES) {
      const result = categorizeWithRules(golden);
      expect(allowed.has(result.category)).toBe(true);
    }
  });
});

describe("confidence calibration", () => {
  it("reports low confidence when no keyword matched", () => {
    expect(ruleConfidence(0, 0)).toBe(CATEGORIZATION.fallbackConfidence);
  });

  it("rises with both evidence and decisiveness", () => {
    const weak = ruleConfidence(4, 0.5);
    const strong = ruleConfidence(12, 8);
    expect(strong).toBeGreaterThan(weak);
    expect(strong).toBeLessThanOrEqual(1);
  });

  it("stays modest when two categories tie, even with strong evidence", () => {
    const tied = ruleConfidence(14, 0.2);
    const decisive = ruleConfidence(14, 9);
    expect(tied).toBeLessThan(decisive);
  });
});

describe("rule and model reconciliation", () => {
  const rules = categorizeWithRules(issue());

  it("lifts confidence when the model agrees", () => {
    const merged = reconcileCategory(rules, 6, {
      category: "Electrical",
      confidence: 0.8,
    }, false);
    expect(merged.category).toBe("Electrical");
    expect(merged.engine).toBe("hybrid");
    expect(merged.confidence).toBeGreaterThan(rules.confidence);
    expect(merged.disagreement).toBeUndefined();
  });

  it("keeps the rule answer when rules were decisive, and records the disagreement", () => {
    const merged = reconcileCategory(rules, 10, {
      category: "Plumbing",
      confidence: 0.9,
    }, false);
    expect(merged.category).toBe("Electrical");
    expect(merged.disagreement).toEqual({
      rules: "Electrical",
      llm: "Plumbing",
      resolvedBy: "rules",
    });
  });

  it("defers to the model when the rule margin was thin", () => {
    const merged = reconcileCategory(rules, 0.5, {
      category: "Plumbing",
      confidence: 0.9,
      rationale: "describes a leaking pipe",
    }, false);
    expect(merged.category).toBe("Plumbing");
    expect(merged.disagreement?.resolvedBy).toBe("llm");
    // One unverified opinion must not read as near-certain.
    expect(merged.confidence).toBeLessThanOrEqual(0.82);
  });

  it("marks the engine as llm-unavailable when the call failed", () => {
    const merged = reconcileCategory(rules, 6, null, true);
    expect(merged.engine).toBe("llm-unavailable");
    expect(merged.category).toBe("Electrical");
  });

  it("stays on rules when no model was configured at all", () => {
    const merged = reconcileCategory(rules, 6, null, false);
    expect(merged.engine).toBe("rules");
  });
});
