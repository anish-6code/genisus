/**
 * The campus knowledge base behind every rule-based decision.
 *
 * This file is what lets CampusFix work with the AI key removed: the lexicons
 * below encode how students at an Indian engineering campus actually describe
 * problems ("tube light not working", "water cooler leaking", "wifi not
 * connecting in AB1"), which a generic classifier has no reason to know.
 *
 * Phrases are matched word-boundary aware and multi-word phrases outscore
 * single words, because "water cooler" is far more informative than "water".
 */

import type { Department, IssueCategory } from "@/types/ai";

/* ----------------------------------------------------------------------------
 * Category lexicons
 * ------------------------------------------------------------------------- */

export interface LexiconEntry {
  /** Lower-case term or phrase. Multi-word phrases are matched as a unit. */
  term: string;
  /** How strongly the term implies the category. Phrases earn more. */
  weight: number;
}

/**
 * Per-category vocabulary. Weights are deliberately coarse:
 *   3.0+  decisive, names the asset or fault unambiguously
 *   2.0   strong
 *   1.0   suggestive on its own, decisive in combination
 */
export const CATEGORY_LEXICON: Record<IssueCategory, LexiconEntry[]> = {
  Electrical: [
    { term: "exposed wire", weight: 4.0 },
    { term: "live wire", weight: 4.0 },
    { term: "short circuit", weight: 4.0 },
    { term: "electric shock", weight: 4.0 },
    { term: "sparking", weight: 3.5 },
    { term: "spark", weight: 2.5 },
    { term: "burning smell", weight: 3.0 },
    { term: "tube light", weight: 3.0 },
    { term: "tubelight", weight: 3.0 },
    { term: "ceiling fan", weight: 3.0 },
    { term: "switch board", weight: 3.0 },
    { term: "switchboard", weight: 3.0 },
    { term: "power socket", weight: 3.0 },
    { term: "plug point", weight: 3.0 },
    { term: "charging point", weight: 3.0 },
    { term: "street light", weight: 3.0 },
    { term: "streetlight", weight: 3.0 },
    { term: "power cut", weight: 2.8 },
    { term: "power outage", weight: 2.8 },
    { term: "no power", weight: 2.5 },
    { term: "mcb", weight: 2.5 },
    { term: "fuse", weight: 2.5 },
    { term: "voltage", weight: 2.2 },
    { term: "electrical", weight: 2.2 },
    { term: "electricity", weight: 2.2 },
    { term: "wiring", weight: 2.2 },
    { term: "socket", weight: 2.0 },
    { term: "bulb", weight: 2.0 },
    { term: "light not working", weight: 2.8 },
    { term: "fan not working", weight: 2.8 },
    { term: "fan", weight: 1.4 },
    { term: "light", weight: 1.0 },
    { term: "wire", weight: 1.6 },
    { term: "generator", weight: 2.0 },
    { term: "ups", weight: 1.8 },
    { term: "inverter", weight: 1.8 },
  ],

  Plumbing: [
    { term: "water dispenser", weight: 4.0 },
    { term: "water cooler", weight: 4.0 },
    { term: "water purifier", weight: 4.0 },
    { term: "ro unit", weight: 3.5 },
    { term: "drinking water", weight: 3.2 },
    { term: "leaking tap", weight: 4.0 },
    { term: "leaking pipe", weight: 4.0 },
    { term: "water leakage", weight: 4.0 },
    { term: "pipe burst", weight: 4.0 },
    { term: "tap", weight: 2.6 },
    { term: "faucet", weight: 2.6 },
    { term: "flush", weight: 3.0 },
    { term: "flush not working", weight: 3.5 },
    { term: "commode", weight: 3.0 },
    { term: "wash basin", weight: 3.0 },
    { term: "washbasin", weight: 3.0 },
    { term: "sink", weight: 2.4 },
    { term: "drainage", weight: 3.0 },
    { term: "drain", weight: 2.4 },
    { term: "sewage", weight: 3.2 },
    { term: "blocked drain", weight: 3.5 },
    { term: "clogged", weight: 2.6 },
    { term: "overflowing", weight: 2.8 },
    { term: "no water", weight: 3.0 },
    { term: "water supply", weight: 2.8 },
    { term: "water not coming", weight: 3.2 },
    { term: "low water pressure", weight: 3.0 },
    { term: "geyser", weight: 2.8 },
    { term: "hot water", weight: 2.2 },
    { term: "leaking", weight: 2.2 },
    { term: "leak", weight: 2.2 },
    { term: "dripping", weight: 2.0 },
    { term: "plumbing", weight: 2.5 },
    { term: "water tank", weight: 2.6 },
    { term: "bore well", weight: 2.0 },
  ],

  "Classroom Equipment": [
    { term: "projector", weight: 4.0 },
    { term: "smart board", weight: 4.0 },
    { term: "smartboard", weight: 4.0 },
    { term: "interactive board", weight: 3.5 },
    { term: "white board", weight: 2.8 },
    { term: "whiteboard", weight: 2.8 },
    { term: "black board", weight: 2.8 },
    { term: "blackboard", weight: 2.8 },
    { term: "podium", weight: 2.8 },
    { term: "microphone", weight: 3.0 },
    { term: "mic not working", weight: 3.2 },
    { term: "speaker", weight: 2.6 },
    { term: "audio system", weight: 2.8 },
    { term: "hdmi", weight: 3.0 },
    { term: "vga", weight: 3.0 },
    { term: "remote", weight: 1.8 },
    { term: "lab computer", weight: 3.5 },
    { term: "lab equipment", weight: 3.5 },
    { term: "oscilloscope", weight: 3.5 },
    { term: "function generator", weight: 3.5 },
    { term: "soldering", weight: 2.8 },
    { term: "microscope", weight: 3.2 },
    { term: "cpu", weight: 2.4 },
    { term: "monitor", weight: 2.4 },
    { term: "keyboard", weight: 2.2 },
    { term: "mouse", weight: 2.0 },
    { term: "printer", weight: 2.6 },
    { term: "xerox", weight: 2.4 },
    { term: "scanner", weight: 2.2 },
    { term: "lab", weight: 1.2 },
    { term: "ac not working", weight: 2.6 },
    { term: "air conditioner", weight: 2.6 },
    { term: "bench broken", weight: 3.0 },
    { term: "desk broken", weight: 3.0 },
    { term: "chair broken", weight: 2.8 },
    { term: "broken chair", weight: 2.8 },
    { term: "bench", weight: 1.8 },
    { term: "desk", weight: 1.6 },
    { term: "chair", weight: 1.6 },
    { term: "furniture", weight: 2.0 },
  ],

  Infrastructure: [
    { term: "ceiling collapse", weight: 4.5 },
    { term: "wall crack", weight: 4.0 },
    { term: "crack in the wall", weight: 4.0 },
    { term: "crack in ceiling", weight: 4.2 },
    { term: "plaster falling", weight: 4.0 },
    { term: "false ceiling", weight: 3.2 },
    { term: "seepage", weight: 3.2 },
    { term: "damp wall", weight: 2.8 },
    { term: "broken window", weight: 3.5 },
    { term: "window pane", weight: 3.0 },
    { term: "broken door", weight: 3.5 },
    { term: "door handle", weight: 3.0 },
    { term: "door lock", weight: 3.0 },
    { term: "lock broken", weight: 3.0 },
    { term: "staircase", weight: 3.0 },
    { term: "stair", weight: 2.2 },
    { term: "railing", weight: 3.0 },
    { term: "handrail", weight: 3.0 },
    { term: "lift not working", weight: 3.5 },
    { term: "lift", weight: 2.6 },
    { term: "elevator", weight: 3.2 },
    { term: "pothole", weight: 3.5 },
    { term: "road damage", weight: 3.2 },
    { term: "pavement", weight: 2.6 },
    { term: "tile broken", weight: 3.0 },
    { term: "broken tile", weight: 3.0 },
    { term: "false floor", weight: 2.4 },
    { term: "paint peeling", weight: 2.4 },
    { term: "roof leaking", weight: 3.4 },
    { term: "gate", weight: 1.8 },
    { term: "bench", weight: 1.6 },
    { term: "shed", weight: 1.8 },
    { term: "parking", weight: 1.8 },
    { term: "building", weight: 1.2 },
    { term: "infrastructure", weight: 2.2 },
  ],

  "Cleanliness and Hygiene": [
    { term: "unclean washroom", weight: 4.2 },
    { term: "dirty washroom", weight: 4.2 },
    { term: "dirty toilet", weight: 4.2 },
    { term: "washroom not cleaned", weight: 4.0 },
    { term: "foul smell", weight: 3.8 },
    { term: "bad smell", weight: 3.4 },
    { term: "stinking", weight: 3.4 },
    { term: "garbage", weight: 3.6 },
    { term: "dustbin", weight: 3.4 },
    { term: "dust bin overflowing", weight: 4.0 },
    { term: "trash", weight: 3.0 },
    { term: "waste not collected", weight: 3.6 },
    { term: "food waste", weight: 3.0 },
    { term: "mosquito", weight: 3.2 },
    { term: "cockroach", weight: 3.6 },
    { term: "rodent", weight: 3.6 },
    { term: "rats", weight: 3.4 },
    { term: "pest", weight: 3.0 },
    { term: "stagnant water", weight: 3.4 },
    { term: "mosquito breeding", weight: 3.8 },
    { term: "not swept", weight: 3.0 },
    { term: "dirty", weight: 2.2 },
    { term: "unhygienic", weight: 3.4 },
    { term: "hygiene", weight: 3.0 },
    { term: "cleaning", weight: 2.4 },
    { term: "not cleaned", weight: 2.8 },
    { term: "soap", weight: 2.4 },
    { term: "hand wash", weight: 2.4 },
    { term: "toilet paper", weight: 2.4 },
    { term: "spitting", weight: 2.0 },
    { term: "litter", weight: 2.8 },
    { term: "stale food", weight: 3.0 },
    { term: "mess food", weight: 2.4 },
  ],

  "Internet and Connectivity": [
    { term: "wifi not working", weight: 4.2 },
    { term: "wi-fi not working", weight: 4.2 },
    { term: "wifi", weight: 3.4 },
    { term: "wi-fi", weight: 3.4 },
    { term: "internet not working", weight: 4.0 },
    { term: "no internet", weight: 3.8 },
    { term: "internet", weight: 2.6 },
    { term: "network", weight: 2.2 },
    { term: "lan port", weight: 3.4 },
    { term: "ethernet", weight: 3.4 },
    { term: "router", weight: 3.6 },
    { term: "access point", weight: 3.6 },
    { term: "bandwidth", weight: 3.0 },
    { term: "slow internet", weight: 3.6 },
    { term: "very slow", weight: 1.6 },
    { term: "buffering", weight: 2.4 },
    { term: "server down", weight: 3.0 },
    { term: "portal not opening", weight: 2.8 },
    { term: "aums", weight: 2.8 },
    { term: "login not working", weight: 2.2 },
    { term: "vpn", weight: 2.6 },
    { term: "dns", weight: 2.6 },
    { term: "packet loss", weight: 3.0 },
    { term: "disconnecting", weight: 2.4 },
    { term: "signal", weight: 1.6 },
    { term: "hotspot", weight: 1.8 },
  ],

  Other: [],
};

/* ----------------------------------------------------------------------------
 * Negation handling
 * ------------------------------------------------------------------------- */

/**
 * Words that, immediately before a term, flip its meaning rather than cancel
 * it. On a complaint portal "no water" and "water not coming" are *stronger*
 * plumbing signals, not weaker ones - so unlike a sentiment classifier we
 * boost rather than negate. These are the patterns we boost.
 */
export const FAULT_INTENSIFIERS = [
  "not working",
  "not coming",
  "no ",
  "broken",
  "damaged",
  "stopped",
  "dead",
  "failed",
  "faulty",
  "out of order",
  "since",
  "completely",
  "totally",
  "again",
] as const;

/* ----------------------------------------------------------------------------
 * Safety vocabulary (drives the priority safety factor)
 * ------------------------------------------------------------------------- */

export interface SafetyTerm {
  term: string;
  /** 0..1 contribution to the safety factor. */
  severity: number;
  /** Shown to the admin as the reason this was flagged. */
  note: string;
}

/**
 * Severity >= PRIORITY.severeHazardThreshold (0.85) escalates straight to
 * Critical. Everything >= safetyCriticalThreshold (0.55) is flagged for
 * mandatory human review and cannot be filed below High.
 */
export const SAFETY_TERMS: SafetyTerm[] = [
  { term: "electric shock", severity: 1.0, note: "risk of electric shock to students" },
  { term: "exposed wire", severity: 0.95, note: "exposed electrical wiring" },
  { term: "live wire", severity: 1.0, note: "live electrical wiring reported" },
  { term: "short circuit", severity: 0.9, note: "short circuit reported" },
  { term: "sparking", severity: 0.88, note: "electrical sparking observed" },
  { term: "burning smell", severity: 0.88, note: "burning smell indicates fire risk" },
  { term: "smoke", severity: 0.9, note: "smoke reported" },
  { term: "fire", severity: 1.0, note: "fire hazard reported" },
  { term: "gas leak", severity: 1.0, note: "gas leak reported" },
  { term: "lpg leak", severity: 1.0, note: "cooking gas leak reported" },
  { term: "cylinder leak", severity: 1.0, note: "gas cylinder leak reported" },
  { term: "ceiling collapse", severity: 0.95, note: "structural collapse risk" },
  { term: "plaster falling", severity: 0.9, note: "material falling from the ceiling onto people below" },
  { term: "crack in ceiling", severity: 0.78, note: "possible structural damage" },
  { term: "wall crack", severity: 0.7, note: "possible structural damage" },
  { term: "railing broken", severity: 0.8, note: "fall risk from broken railing" },
  { term: "broken railing", severity: 0.8, note: "fall risk from broken railing" },
  { term: "slippery", severity: 0.68, note: "slip and fall risk" },
  { term: "slip", severity: 0.55, note: "slip risk" },
  { term: "skidding", severity: 0.62, note: "vehicles skidding - accident risk" },
  { term: "skid", severity: 0.62, note: "skidding - accident risk" },
  { term: "rodent", severity: 0.6, note: "rodents carry disease" },
  { term: "broken glass", severity: 0.75, note: "injury risk from broken glass" },
  { term: "shattered", severity: 0.7, note: "broken glass or panel" },
  { term: "lift stuck", severity: 0.85, note: "entrapment risk in lift" },
  { term: "trapped", severity: 0.9, note: "someone may be trapped" },
  { term: "snake", severity: 0.8, note: "animal hazard reported" },
  { term: "stray dog", severity: 0.6, note: "animal hazard reported" },
  { term: "injury", severity: 0.85, note: "injury already occurred" },
  { term: "injured", severity: 0.85, note: "injury already occurred" },
  { term: "someone got hurt", severity: 0.9, note: "injury already occurred" },
  { term: "fell down", severity: 0.7, note: "fall already occurred" },
  { term: "electrocution", severity: 1.0, note: "electrocution risk" },
  { term: "water near socket", severity: 0.9, note: "water in contact with electrical fitting" },
  { term: "water on electrical", severity: 0.9, note: "water in contact with electrical fitting" },
  { term: "no light", severity: 0.5, note: "unlit area raises safety concern" },
  { term: "dark", severity: 0.4, note: "poorly lit area" },
  { term: "contaminated", severity: 0.8, note: "possible contaminated drinking water" },
  { term: "dirty water", severity: 0.72, note: "possible contaminated drinking water" },
  { term: "muddy water", severity: 0.72, note: "possible contaminated drinking water" },
  { term: "worms", severity: 0.85, note: "contamination in drinking water or food" },
  { term: "food poisoning", severity: 0.95, note: "health incident reported" },
  { term: "mosquito breeding", severity: 0.6, note: "disease vector risk" },
  { term: "sewage", severity: 0.65, note: "sanitation and health risk" },
  { term: "contagion", severity: 0.7, note: "health risk" },
];

/**
 * Dangerous *combinations*. Individually mild terms can together describe a
 * serious hazard - water plus a socket, or darkness plus a staircase. Each
 * group requires at least one term from every array to fire.
 */
export const SAFETY_COMBINATIONS: Array<{
  groups: string[][];
  severity: number;
  note: string;
}> = [
  {
    groups: [["water", "leak", "wet", "leaking"], ["socket", "switch", "wire", "plug", "electrical", "panel"]],
    severity: 0.9,
    note: "water reported near an electrical fitting",
  },
  {
    groups: [["dark", "no light", "light not working", "unlit"], ["stair", "staircase", "steps"]],
    severity: 0.7,
    note: "unlit staircase is a fall risk",
  },
  {
    // "water" alone is far too generic to pair with "floor": a report of "no
    // water on the 2nd floor" was being flagged as a slip hazard. The wetness
    // has to be stated explicitly.
    groups: [
      ["wet", "slippery", "water is spreading", "water spreading", "water logged", "waterlogged", "puddle", "water collecting", "water collected"],
      ["stair", "staircase", "steps", "floor", "walkway", "corridor", "passage"],
    ],
    severity: 0.65,
    note: "wet walking surface is a slip risk",
  },
  {
    groups: [["broken", "cracked", "shattered"], ["glass", "window", "pane", "mirror"]],
    severity: 0.7,
    note: "broken glass is an injury risk",
  },
  {
    groups: [["no water", "water not coming", "empty"], ["hostel", "washroom", "toilet", "mess"]],
    // Below the safety-critical threshold on purpose: this is a welfare and
    // sanitation problem that should raise urgency, but calling it a safety
    // hazard would dilute a flag that must mean "someone could be hurt".
    severity: 0.5,
    note: "loss of water supply in a residential area",
  },
  {
    // "smell of gas", "cylinder may be leaking" - neither phrase is in the
    // single-term list, but together they describe a gas leak.
    groups: [["gas", "lpg", "cylinder"], ["smell", "leak", "leaking", "leakage"]],
    severity: 1.0,
    note: "a possible gas leak was reported",
  },
  {
    // An unlit outdoor route students walk at night.
    groups: [["dark", "no light", "light not working", "unlit"], ["path", "pathway", "walkway", "road", "gate", "outside", "night", "hostel"]],
    severity: 0.7,
    note: "an unlit route that students use at night",
  },
  {
    groups: [["falling", "fell", "collapse", "collapsed"], ["ceiling", "plaster", "slab", "panel", "tile"]],
    severity: 0.9,
    note: "material is falling from the structure",
  },
  {
    groups: [["contaminated", "dirty", "muddy", "worms", "insects"], ["drinking water", "water dispenser", "water tank", "ro unit"]],
    severity: 0.85,
    note: "possible contamination of drinking water",
  },
  {
    // Pests matter where food is served. The same sighting in a storeroom is
    // a housekeeping job, so the food-area term is required for this to fire.
    groups: [["cockroach", "rodent", "rat", "pest", "fly", "flies", "insect"], ["mess", "canteen", "kitchen", "cafeteria", "food", "dining", "serving"]],
    severity: 0.62,
    note: "pests reported where food is served",
  },
];

/* ----------------------------------------------------------------------------
 * Exposure: how many people a location touches
 * ------------------------------------------------------------------------- */

/**
 * 0..1 footprint weight per location keyword. A fault in a 300-seat auditorium
 * affects far more people than the same fault in a single staff cabin, and PS 9
 * lists "number of people potentially affected" as a priority factor.
 */
export const LOCATION_EXPOSURE: Array<{ keyword: string; exposure: number }> = [
  { keyword: "auditorium", exposure: 1.0 },
  { keyword: "amriteshwari hall", exposure: 1.0 },
  { keyword: "main library", exposure: 0.95 },
  { keyword: "library", exposure: 0.9 },
  { keyword: "main canteen", exposure: 0.92 },
  { keyword: "mess", exposure: 0.92 },
  { keyword: "canteen", exposure: 0.85 },
  { keyword: "cafeteria", exposure: 0.85 },
  { keyword: "exam hall", exposure: 0.95 },
  { keyword: "seminar hall", exposure: 0.8 },
  { keyword: "lecture hall", exposure: 0.8 },
  { keyword: "hostel", exposure: 0.85 },
  { keyword: "corridor", exposure: 0.7 },
  { keyword: "staircase", exposure: 0.7 },
  { keyword: "lift", exposure: 0.7 },
  { keyword: "entrance", exposure: 0.7 },
  { keyword: "main gate", exposure: 0.7 },
  { keyword: "parking", exposure: 0.6 },
  { keyword: "ground", exposure: 0.6 },
  { keyword: "playground", exposure: 0.6 },
  { keyword: "basketball court", exposure: 0.55 },
  { keyword: "washroom", exposure: 0.75 },
  { keyword: "toilet", exposure: 0.75 },
  { keyword: "restroom", exposure: 0.75 },
  { keyword: "lab", exposure: 0.6 },
  { keyword: "laboratory", exposure: 0.6 },
  { keyword: "classroom", exposure: 0.6 },
  { keyword: "class room", exposure: 0.6 },
  { keyword: "block", exposure: 0.55 },
  { keyword: "department", exposure: 0.45 },
  { keyword: "office", exposure: 0.35 },
  { keyword: "staff room", exposure: 0.3 },
  { keyword: "cabin", exposure: 0.2 },
  { keyword: "room", exposure: 0.3 },
];

/** Phrases in the description that imply a wide blast radius. */
export const SCOPE_PHRASES: Array<{ phrase: string; exposure: number }> = [
  { phrase: "entire block", exposure: 1.0 },
  { phrase: "whole block", exposure: 1.0 },
  { phrase: "entire floor", exposure: 0.9 },
  { phrase: "whole floor", exposure: 0.9 },
  { phrase: "all classrooms", exposure: 0.95 },
  { phrase: "all students", exposure: 0.95 },
  { phrase: "everyone", exposure: 0.8 },
  { phrase: "all rooms", exposure: 0.85 },
  { phrase: "entire hostel", exposure: 1.0 },
  { phrase: "both floors", exposure: 0.8 },
  { phrase: "many students", exposure: 0.75 },
  { phrase: "hundreds of", exposure: 0.9 },
  { phrase: "all the taps", exposure: 0.8 },
  { phrase: "every floor", exposure: 0.9 },
  { phrase: "only one", exposure: 0.2 },
  { phrase: "my room", exposure: 0.15 },
  { phrase: "single", exposure: 0.2 },
];

/* ----------------------------------------------------------------------------
 * Activity disruption
 * ------------------------------------------------------------------------- */

/** Terms showing the fault is blocking teaching, exams or lab work right now. */
export const DISRUPTION_TERMS: Array<{ term: string; weight: number; note: string }> = [
  { term: "exam", weight: 1.0, note: "affects examinations" },
  { term: "examination", weight: 1.0, note: "affects examinations" },
  { term: "internal", weight: 0.7, note: "affects internal assessments" },
  { term: "practical exam", weight: 1.0, note: "affects practical examinations" },
  { term: "viva", weight: 0.85, note: "affects viva examinations" },
  { term: "class is going on", weight: 0.9, note: "class in progress" },
  { term: "ongoing class", weight: 0.9, note: "class in progress" },
  { term: "during class", weight: 0.85, note: "affects scheduled class" },
  { term: "lecture", weight: 0.7, note: "affects scheduled lecture" },
  { term: "lab session", weight: 0.85, note: "affects laboratory session" },
  { term: "lab exam", weight: 1.0, note: "affects laboratory examination" },
  { term: "submission", weight: 0.75, note: "affects assignment submission" },
  { term: "deadline", weight: 0.7, note: "affects a deadline" },
  { term: "placement", weight: 0.9, note: "affects placement activity" },
  { term: "interview", weight: 0.85, note: "affects interviews" },
  { term: "online class", weight: 0.85, note: "affects online class" },
  { term: "cannot attend", weight: 0.8, note: "students unable to attend" },
  { term: "unable to conduct", weight: 0.9, note: "session cannot be conducted" },
  { term: "class cancelled", weight: 0.9, note: "class already cancelled" },
  { term: "event", weight: 0.6, note: "affects a campus event" },
  { term: "seminar", weight: 0.65, note: "affects a seminar" },
  { term: "workshop", weight: 0.65, note: "affects a workshop" },
  { term: "tomorrow", weight: 0.5, note: "time-bound: needed by tomorrow" },
  { term: "urgent", weight: 0.5, note: "reporter marked it urgent" },
  { term: "immediately", weight: 0.5, note: "reporter asked for immediate action" },
  // Phrasings students actually use for "this is stopping us working". Added
  // after the golden set showed the list above only caught explicit exam talk
  // and missed the ordinary "we cannot use it" complaint entirely.
  { term: "classes", weight: 0.55, note: "affects scheduled classes" },
  { term: "could not take the class", weight: 0.85, note: "a class could not be taken" },
  { term: "cannot complete", weight: 0.8, note: "students cannot complete their work" },
  { term: "could not complete", weight: 0.8, note: "students could not complete their work" },
  { term: "not able to complete", weight: 0.8, note: "students cannot complete their work" },
  { term: "cannot use", weight: 0.6, note: "the facility cannot be used" },
  { term: "unusable", weight: 0.7, note: "the facility has become unusable" },
  { term: "not able to", weight: 0.5, note: "students are blocked from doing something" },
  { term: "unable to", weight: 0.5, note: "students are blocked from doing something" },
  { term: "practical", weight: 0.6, note: "affects practical sessions" },
  { term: "submissions", weight: 0.6, note: "affects submissions" },
  { term: "due today", weight: 0.7, note: "work is due today" },
  { term: "affected", weight: 0.45, note: "reporter states people are affected" },
  { term: "difficult to", weight: 0.4, note: "makes normal use difficult" },
  { term: "have to use the stairs", weight: 0.6, note: "forces people onto the stairs" },
  { term: "guest lecture", weight: 0.7, note: "affects a scheduled guest lecture" },
  { term: "placement drive", weight: 0.9, note: "affects a placement drive" },
];

/**
 * How long the fault has *existed*, as stated in the report.
 *
 * This is distinct from how long the report has been open. A complaint filed
 * one minute ago about a tap that has leaked for a week is not a fresh
 * problem, and the golden set showed the model was treating it as one. Each
 * pattern maps to an approximate age in hours.
 */
export const DURATION_PATTERNS: Array<{ pattern: RegExp; hours: number; label: string }> = [
  { pattern: /\bsince (?:this )?morning\b/, hours: 6, label: "since this morning" },
  { pattern: /\bsince yesterday\b/, hours: 24, label: "since yesterday" },
  { pattern: /\bsince (?:last|past) night\b/, hours: 14, label: "since last night" },
  { pattern: /\b(?:since|for|from) (?:the )?(?:last |past )?(\d+) days?\b/, hours: 24, label: "for several days" },
  { pattern: /\b(?:since|for|from) (?:the )?(?:last |past )?two days\b/, hours: 48, label: "for two days" },
  { pattern: /\b(?:since|for|from) (?:the )?(?:last |past )?three days\b/, hours: 72, label: "for three days" },
  { pattern: /\b(?:since|for|from) (?:the )?(?:last |past )?(?:a )?week\b/, hours: 168, label: "for a week" },
  { pattern: /\b(?:since|for|from) (?:the )?(?:last |past )?(?:two|2) weeks\b/, hours: 336, label: "for two weeks" },
  { pattern: /\b(?:since|for|from) (?:the )?(?:last |past )?month\b/, hours: 720, label: "for a month" },
  { pattern: /\bnot (?:been )?(?:cleaned|working|fixed|repaired) (?:for|since) (\d+) days?\b/, hours: 24, label: "unattended for days" },
  { pattern: /\bstill not (?:fixed|repaired|working)\b/, hours: 72, label: "still not fixed" },
  { pattern: /\bnot yet (?:fixed|repaired)\b/, hours: 72, label: "not yet fixed" },
];

/** Terms showing the fault repeats - PS 9 counts recurrence toward priority. */
export const RECURRENCE_TERMS = [
  "again",
  "repeatedly",
  "every day",
  "everyday",
  "daily",
  "third time",
  "second time",
  "many times",
  "same problem",
  "still not fixed",
  "not yet fixed",
  "reported earlier",
  "already reported",
  "last week also",
  "keeps happening",
  "recurring",
  "frequently",
] as const;

/* ----------------------------------------------------------------------------
 * Physical assets - the backbone of duplicate detection
 * ------------------------------------------------------------------------- */

/**
 * Canonical campus assets. Two reports naming the same asset in the same place
 * are very probably the same problem, which makes asset overlap a much sharper
 * duplicate signal than raw word overlap. Each entry maps surface forms to one
 * canonical name.
 */
export const ASSET_SYNONYMS: Record<string, string[]> = {
  "water dispenser": ["water dispenser", "water cooler", "water purifier", "ro unit", "ro water", "drinking water unit", "water filter"],
  tap: ["tap", "faucet", "nal"],
  washbasin: ["wash basin", "washbasin", "sink", "basin"],
  toilet: ["toilet", "commode", "wc", "flush", "urinal"],
  "tube light": ["tube light", "tubelight", "light", "bulb", "lamp", "led light"],
  fan: ["fan", "ceiling fan", "exhaust fan", "wall fan"],
  "air conditioner": ["ac", "air conditioner", "air conditioning", "split ac"],
  socket: ["socket", "plug point", "power socket", "charging point", "power point", "switch board", "switchboard"],
  projector: ["projector", "beamer", "lcd projector", "projector lamp"],
  "smart board": ["smart board", "smartboard", "interactive board", "digital board"],
  microphone: ["mic", "microphone", "collar mic"],
  speaker: ["speaker", "audio system", "sound system"],
  computer: ["computer", "pc", "desktop", "cpu", "system", "lab computer"],
  printer: ["printer", "xerox machine", "photocopier", "printing machine"],
  "wifi access point": ["wifi", "wi-fi", "access point", "router", "wireless"],
  lift: ["lift", "elevator"],
  door: ["door", "door handle", "door lock", "latch"],
  window: ["window", "window pane", "glass pane"],
  bench: ["bench", "desk", "table", "chair", "seat"],
  dustbin: ["dustbin", "dust bin", "garbage bin", "trash can", "waste bin"],
  staircase: ["staircase", "stairs", "steps", "stairway"],
  railing: ["railing", "handrail", "banister"],
  "false ceiling": ["false ceiling", "ceiling panel", "ceiling tile"],
  geyser: ["geyser", "water heater"],
  "street light": ["street light", "streetlight", "pole light", "campus light"],
  drain: ["drain", "drainage", "gutter", "manhole"],
  "water tank": ["water tank", "overhead tank", "sump"],
  pipe: ["pipe", "pipeline", "plumbing line"],
};

/* ----------------------------------------------------------------------------
 * Location vocabulary
 * ------------------------------------------------------------------------- */

/**
 * Surface forms for campus locations, used to normalise free text before
 * comparing two reports. "AB-1", "ab1 block" and "academic block 1" must all
 * compare equal or duplicate detection silently fails on location.
 */
export const LOCATION_SYNONYMS: Record<string, string[]> = {
  ab1: ["ab1", "ab-1", "ab 1", "academic block 1", "academic block one", "a block"],
  ab2: ["ab2", "ab-2", "ab 2", "academic block 2", "academic block two", "b block"],
  ab3: ["ab3", "ab-3", "ab 3", "academic block 3", "academic block three", "c block"],
  library: ["library", "central library", "main library", "reading room"],
  "main canteen": ["main canteen", "central canteen", "food court"],
  "it canteen": ["it canteen", "it cafeteria"],
  "mba canteen": ["mba canteen", "mba cafeteria", "management canteen"],
  mess: ["mess", "hostel mess", "dining hall"],
  "boys hostel": ["boys hostel", "mens hostel", "gents hostel", "bh"],
  "girls hostel": ["girls hostel", "ladies hostel", "womens hostel", "gh"],
  auditorium: ["auditorium", "amriteshwari hall", "main auditorium"],
  "sports complex": ["sports complex", "gym", "gymnasium", "indoor stadium"],
  playground: ["playground", "ground", "football ground", "cricket ground"],
  "basketball court": ["basketball court", "bball court"],
  "parking area": ["parking", "parking area", "two wheeler parking", "bike parking"],
  "main gate": ["main gate", "entrance gate", "front gate"],
  "medical centre": ["medical centre", "medical center", "health centre", "dispensary", "clinic"],
  "admin block": ["admin block", "administration block", "administrative block", "office block"],
  workshop: ["workshop", "mechanical workshop", "central workshop"],
};

/** Words that describe a floor, so "2nd floor" and "second floor" unify. */
export const FLOOR_SYNONYMS: Record<string, string[]> = {
  "0": ["ground floor", "gf", "ground"],
  "1": ["first floor", "1st floor", "1 floor"],
  "2": ["second floor", "2nd floor", "2 floor"],
  "3": ["third floor", "3rd floor", "3 floor"],
  "4": ["fourth floor", "4th floor", "4 floor"],
  "5": ["fifth floor", "5th floor", "5 floor"],
};

/* ----------------------------------------------------------------------------
 * Department routing
 * ------------------------------------------------------------------------- */

/** Default owner per category when nothing more specific applies. */
export const CATEGORY_TO_DEPARTMENT: Record<IssueCategory, Department> = {
  Electrical: "Electrical Maintenance",
  Plumbing: "Plumbing and Water Supply",
  "Classroom Equipment": "Lab and Equipment Support",
  Infrastructure: "Civil and Infrastructure",
  "Cleanliness and Hygiene": "Housekeeping and Sanitation",
  "Internet and Connectivity": "IT and Networking",
  Other: "Campus Administration",
};

/**
 * Overrides that beat the category default. A projector reported under
 * "Electrical" is still an equipment job; a computer that will not connect is a
 * networking job, not an equipment job.
 */
export const DEPARTMENT_OVERRIDES: Array<{
  terms: string[];
  department: Department;
  note: string;
}> = [
  {
    terms: ["wifi", "wi-fi", "internet", "lan", "ethernet", "router", "access point", "network", "aums", "portal"],
    department: "IT and Networking",
    note: "network keywords present",
  },
  {
    terms: ["projector", "smart board", "smartboard", "microphone", "speaker", "hdmi", "lab equipment", "oscilloscope", "microscope", "lab computer"],
    department: "Lab and Equipment Support",
    note: "teaching or laboratory equipment named",
  },
  {
    terms: ["garbage", "dustbin", "foul smell", "not cleaned", "sweeping", "cockroach", "rodent", "pest", "litter", "unhygienic"],
    department: "Housekeeping and Sanitation",
    note: "sanitation keywords present",
  },
  {
    terms: ["water dispenser", "water cooler", "tap", "flush", "drainage", "sewage", "leaking pipe", "geyser", "water supply"],
    department: "Plumbing and Water Supply",
    note: "water or sanitation fitting named",
  },
  {
    terms: ["exposed wire", "live wire", "short circuit", "tube light", "switchboard", "socket", "power cut", "mcb", "street light", "generator"],
    department: "Electrical Maintenance",
    note: "electrical fitting named",
  },
  {
    terms: ["ceiling", "wall crack", "plaster", "staircase", "railing", "pothole", "window pane", "door lock", "lift", "seepage", "tile"],
    department: "Civil and Infrastructure",
    note: "civil or structural element named",
  },
];

/* ----------------------------------------------------------------------------
 * Fault vocabulary
 * ------------------------------------------------------------------------- */

/**
 * Canonical fault descriptions.
 *
 * Asset synonyms alone were not enough. Two reports about the same bin at the
 * same canteen - one saying "overflowing", the other "full and nobody has
 * collected it" - share the asset and the location but almost no words, so
 * text similarity graded them as unrelated when they are plainly the same
 * complaint. Collapsing the *fault* to a canonical verb fixes that class of
 * miss at the normalisation layer, without loosening any threshold.
 *
 * Keys are the canonical form; values are the surface forms to collapse.
 */
export const FAULT_SYNONYMS: Record<string, string[]> = {
  "not working": [
    "not working",
    "not functioning",
    "non functional",
    "stopped working",
    "out of order",
    "not turning on",
    "does not turn on",
    "not switching on",
    "does not start",
    "not starting",
    "no longer works",
    "has stopped",
    "is dead",
    "not giving",
    "not coming",
  ],
  leaking: ["leaking", "leakage", "leaks", "dripping", "seeping", "seepage", "oozing"],
  overflowing: [
    "overflowing",
    "overflow",
    "not collected",
    "not been collected",
    "piled up",
    "heaped",
    "scattered around",
  ],
  blocked: ["blocked", "clogged", "choked", "jammed", "stuck", "backed up"],
  dirty: [
    "dirty",
    "unclean",
    "not cleaned",
    "not been cleaned",
    "filthy",
    "unhygienic",
    "messy",
    "not swept",
  ],
  broken: ["broken", "damaged", "cracked", "shattered", "busted", "snapped"],
  garbage: ["garbage", "waste", "trash", "rubbish", "litter"],
  smell: ["smell", "smells", "stinking", "stink", "odour", "odor"],
  slow: ["slow", "sluggish", "very slow", "extremely slow", "lagging"],
};
