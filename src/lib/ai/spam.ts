/**
 * Spam and abuse suspicion flags, with explanations.
 *
 * The admin verification step exists because some submissions are not real
 * complaints: test entries, keyboard mashing, adverts, abuse, the same report
 * pasted ten times. This module tells the admin which ones deserve a closer
 * look and says *why*, so they spend their review time on the right rows.
 *
 * Three rules shape every decision in here:
 *
 *   1. It never rejects. `autoReject` is the literal type `false`. The output
 *      is a flag on a row the admin still sees and still decides on.
 *   2. It never buries a hazard. A report that looks like a genuine safety
 *      danger is capped at "low" suspicion however odd the wording, because
 *      wrongly flagging spam as real costs a minute, and wrongly flagging a
 *      real exposed wire as spam could cost far more.
 *   3. Every flag carries a plain-language reason. A "suspicious" label with
 *      no explanation is exactly the unexplainable AI the brief rules out.
 *
 * Signals are deliberately cheap and offline, so spam checking works with no
 * API key like the rest of the module.
 */

import { PRIORITY, SPAM } from "./config";
import type {
  ExistingIssue,
  IssueInput,
  Reason,
  SpamAssessment,
  SpamSuspicion,
} from "@/types/ai";
import {
  clamp01,
  descriptionSimilarity,
  round,
  titleSimilarity,
  tokenizeRaw,
} from "@/lib/similarity/metrics";
import { basicNormalize } from "@/lib/similarity/normalize";

const HOUR_MS = 3_600_000;

/** Words that, alone, make a report a test entry rather than a complaint. */
const PLACEHOLDER_WORDS = new Set([
  "test", "testing", "tested", "dummy", "lorem", "ipsum", "sample", "demo",
  "abc", "xyz", "hello", "hey", "hi", "trial", "asdf", "qwerty", "foo", "bar",
]);

const KEYBOARD_ROWS = ["qwertyuiop", "asdfghjkl", "zxcvbnm", "1234567890"];

/**
 * Phrases typical of adverts and scams. Kept short and specific: a generic
 * word like "offer" appears in genuine complaints ("offered no help").
 */
const PROMO_PHRASES = [
  "click here", "buy now", "subscribe", "whatsapp me", "earn money",
  "free gift", "limited offer", "visit our", "follow us", "dm me",
];

/**
 * Abusive wording. Weighted low on purpose: students who are genuinely angry
 * about a month-old leak do swear, and that must still reach an admin.
 */
const ABUSIVE_WORDS = new Set([
  "idiot", "idiots", "stupid", "fool", "fools", "bastard", "bastards",
  "scoundrel", "scoundrels", "useless", "nonsense",
]);

/**
 * How strongly a letter-only word looks typed by mashing the keyboard:
 *   1    repeated characters or a run along a keyboard row ("asdfgh", "aaaaa")
 *   0.5  no vowels at all ("wrkng", "bcdfgh")
 *   0    looks like a word
 *
 * The no-vowel case is deliberately only half-weight. Students type in SMS
 * shorthand ("wifi nt wrkng pls fix") and that is a genuine complaint; an
 * earlier version treated it as mashing and flagged real reports. Shorthand
 * can contain a vowel-free word or two, whereas mashing reliably produces
 * keyboard-row runs and repeats.
 */
export function mashStrength(word: string): 0 | 0.5 | 1 {
  if (word.length < 4) return 0;
  if (/(.)\1{3,}/.test(word)) return 1;
  for (let i = 0; i + 4 <= word.length; i++) {
    const window = word.slice(i, i + 4);
    for (const row of KEYBOARD_ROWS) {
      if (row.includes(window) || [...row].reverse().join("").includes(window)) {
        return 1;
      }
    }
  }
  return /[aeiouy]/.test(word) ? 0 : 0.5;
}

/** A letter-only word that looks typed by mashing the keyboard. */
export function looksLikeMash(word: string): boolean {
  return mashStrength(word) > 0;
}

interface Signal {
  code: string;
  /** Independent probability-style weight, combined with noisy-OR below. */
  weight: number;
  message: string;
  evidence?: string[];
}

function contentSignals(input: IssueInput, hasCampusVocabulary: boolean): Signal[] {
  const signals: Signal[] = [];
  const rawText = `${input.title} ${input.description}`;
  const normalized = basicNormalize(rawText);
  const words = normalized.split(" ").filter((w) => /^[a-z0-9]+$/.test(w));
  const letterWords = words.filter((w) => /^[a-z]+$/.test(w));
  const meaningful = tokenizeRaw(rawText);

  // Placeholder / test entries.
  const titleNorm = basicNormalize(input.title);
  const descTokens = tokenizeRaw(input.description);
  const titleIsPlaceholder =
    titleNorm.length > 0 && titleNorm.split(" ").every((w) => PLACEHOLDER_WORDS.has(w));
  const bodyIsPlaceholder =
    descTokens.length > 0 && descTokens.every((w) => PLACEHOLDER_WORDS.has(w));
  if (titleIsPlaceholder || bodyIsPlaceholder) {
    signals.push({
      code: "PLACEHOLDER_TEXT",
      weight: 0.6,
      message: "The text looks like a test or placeholder entry rather than a real complaint.",
      evidence: [titleIsPlaceholder ? input.title.trim() : input.description.trim().slice(0, 40)],
    });
  }

  // Keyboard mashing. Unique words only, so one typo repeated in the title and
  // the description is not counted twice.
  const uniqueWords = [...new Set(letterWords)];
  const mashed = uniqueWords.filter(looksLikeMash);
  const mashEvidence = uniqueWords.reduce((sum, w) => sum + mashStrength(w), 0);
  if (mashEvidence >= 2 || (mashEvidence >= 1 && uniqueWords.length <= 3)) {
    const mostly = mashed.length / Math.max(1, uniqueWords.length) >= 0.75;
    signals.push({
      code: "GIBBERISH",
      weight: mostly ? 0.85 : 0.6,
      message: mostly
        ? "Almost all of the text looks like random keystrokes rather than words."
        : "Parts of the text look like random keystrokes rather than words.",
      evidence: mashed.slice(0, 3),
    });
  }

  // Too little to act on.
  if (meaningful.length < SPAM.minMeaningfulWords) {
    signals.push({
      code: "TOO_THIN",
      weight: 0.25,
      message: "The report has too few meaningful words to understand what is wrong.",
    });
  }

  // Title pasted into the description.
  if (
    basicNormalize(input.title).length > 0 &&
    basicNormalize(input.title) === basicNormalize(input.description)
  ) {
    signals.push({
      code: "TITLE_EQUALS_DESCRIPTION",
      weight: 0.15,
      message: "The description only repeats the title and adds no detail.",
    });
  }

  // Nothing campus-related at all, on top of other weak signals.
  if (!hasCampusVocabulary) {
    signals.push({
      code: "NO_CAMPUS_VOCABULARY",
      weight: 0.12,
      message: "No campus facility or fault wording was recognised.",
    });
  }

  // Adverts and scams.
  const lower = rawText.toLowerCase();
  const promo = PROMO_PHRASES.filter((p) => lower.includes(p));
  const hasUrl = /(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|in|xyz|ly|co)\b)/i.test(rawText);
  const hasPhone = /(?:\+?91[\s-]?)?\b[6-9]\d{9}\b/.test(rawText.replace(/[\s-]/g, ""));
  if (promo.length > 0 || hasUrl || hasPhone) {
    signals.push({
      code: "PROMOTIONAL_CONTENT",
      weight: promo.length > 0 ? 0.7 : 0.45,
      message: "The text contains a link, phone number or advert-style wording.",
      evidence: [...promo, ...(hasUrl ? ["link"] : []), ...(hasPhone ? ["phone number"] : [])],
    });
  }

  // Abuse. Low weight: genuine complaints are sometimes angry.
  const abusive = words.filter((w) => ABUSIVE_WORDS.has(w));
  if (abusive.length > 0) {
    signals.push({
      code: "ABUSIVE_LANGUAGE",
      weight: 0.25,
      message: "The text contains abusive wording. Angry complaints can still be genuine, so read it before deciding.",
      evidence: [...new Set(abusive)].slice(0, 3),
    });
  }

  // Shouting.
  const letters = rawText.replace(/[^A-Za-z]/g, "");
  if (letters.length >= 12) {
    const upper = letters.replace(/[^A-Z]/g, "").length / letters.length;
    if (upper >= SPAM.shoutingRatio) {
      signals.push({
        code: "ALL_CAPS",
        weight: 0.1,
        message: "The text is written almost entirely in capitals.",
      });
    }
  }

  return signals;
}

function behaviourSignals(
  input: IssueInput,
  existing: ExistingIssue[],
  now: Date,
): Signal[] {
  const signals: Signal[] = [];
  if (!input.reporterId) return signals;

  const mine = existing.filter(
    (issue) => issue.reporterId && issue.reporterId === input.reporterId && issue.id !== input.id,
  );
  const at = input.reportedAt ? new Date(input.reportedAt).getTime() : now.getTime();
  const ageHours = (issue: ExistingIssue) =>
    Math.abs(at - new Date(issue.reportedAt).getTime()) / HOUR_MS;

  // The same person filing the same thing again. (Two different people
  // reporting the same fault is a duplicate, handled elsewhere, and is good.)
  const repeats = mine.filter(
    (issue) =>
      ageHours(issue) <= SPAM.repeatWindowHours &&
      titleSimilarity(input.title, issue.title) >= 0.8 &&
      descriptionSimilarity(input.description, issue.description) >= 0.7,
  );
  if (repeats.length > 0) {
    signals.push({
      code: "REPEAT_SUBMISSION",
      weight: 0.5,
      message: `The same reporter filed a near-identical complaint ${repeats.length === 1 ? "once" : `${repeats.length} times`} in the last ${SPAM.repeatWindowHours} hours.`,
      evidence: repeats.map((r) => r.id).slice(0, 3),
    });
  }

  const recent = mine.filter((issue) => ageHours(issue) <= SPAM.burstWindowHours);
  if (recent.length + 1 >= SPAM.burstCount) {
    signals.push({
      code: "SUBMISSION_BURST",
      weight: 0.45,
      message: `${recent.length + 1} complaints from the same reporter within ${SPAM.burstWindowHours} hour${SPAM.burstWindowHours === 1 ? "" : "s"}.`,
    });
  }

  return signals;
}

function bandFor(score: number): SpamSuspicion {
  if (score >= SPAM.highThreshold) return "high";
  if (score >= SPAM.elevatedThreshold) return "elevated";
  if (score >= SPAM.lowThreshold) return "low";
  return "none";
}

export interface SpamOptions {
  existing?: ExistingIssue[];
  now?: Date;
  /** Whether the categorizer recognised any campus vocabulary. */
  hasCampusVocabulary?: boolean;
  /** Safety-risk factor value (0..1) from the priority model. */
  safetyValue?: number;
}

export function assessSpam(input: IssueInput, options: SpamOptions = {}): SpamAssessment {
  const now = options.now ?? new Date();
  const signals = [
    ...contentSignals(input, options.hasCampusVocabulary ?? true),
    ...behaviourSignals(input, options.existing ?? [], now),
  ];

  // Noisy-OR: independent weak signals add up without ever exceeding 1.
  let score = round(clamp01(1 - signals.reduce((p, s) => p * (1 - s.weight), 1)), 3);
  let suspicion = bandFor(score);

  const flags: Reason[] = signals
    .sort((a, b) => b.weight - a.weight)
    .map((s) => ({
      code: s.code,
      message: s.message,
      impact: round(s.weight * 100, 0),
      ...(s.evidence ? { evidence: s.evidence } : {}),
    }));

  // A real hazard must never be buried by an odd-looking description.
  const hazard = (options.safetyValue ?? 0) >= PRIORITY.safetyCriticalThreshold;
  if (hazard && (suspicion === "elevated" || suspicion === "high")) {
    suspicion = "low";
    score = Math.min(score, SPAM.elevatedThreshold - 0.01);
    flags.unshift({
      code: "HAZARD_NOT_SUPPRESSED",
      message: "The report also describes a possible safety hazard, so it is treated as genuine until a person has reviewed it.",
      impact: 0,
    });
  }

  return {
    suspicion,
    score,
    flags,
    requiresAdminAttention: suspicion === "elevated" || suspicion === "high",
    autoReject: false,
    note: "Advisory only. A flagged report is still submitted and shown to the admin; nothing is rejected automatically.",
  };
}
