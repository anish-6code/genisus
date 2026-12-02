/**
 * Request validation for the AI routes.
 *
 * Every AI endpoint accepts free text that a student typed, which makes these
 * schemas the module's security boundary. They enforce three things:
 *   - shape, so a malformed body returns 400 instead of throwing inside a
 *     scoring function;
 *   - size, so nobody can post a 10 MB description and burn our CPU or our
 *     model quota;
 *   - taxonomy, so a category or status that does not exist can never reach
 *     the database through an AI suggestion.
 *
 * Zod is already a natural fit here and Member 3 uses it for the issue routes
 * too, so the error format stays consistent across the whole API.
 */

import { z } from "zod";
import { API_LIMITS } from "../config";
import {
  DEPARTMENTS,
  ISSUE_CATEGORIES,
  ISSUE_PRIORITIES,
  ISSUE_STATUSES,
} from "@/types/ai";

/** Trim, then reject blank-after-trim strings with a readable message. */
const requiredText = (max: number, field: string) =>
  z
    .string({ required_error: `${field} is required` })
    .trim()
    .min(3, `${field} must be at least 3 characters`)
    .max(max, `${field} must be at most ${max} characters`);

export const categorySchema = z.enum(ISSUE_CATEGORIES);
export const prioritySchema = z.enum(ISSUE_PRIORITIES);
export const statusSchema = z.enum(ISSUE_STATUSES);
export const departmentSchema = z.enum(DEPARTMENTS);

/** The issue being analysed. */
export const issueInputSchema = z.object({
  id: z.string().uuid().optional(),
  title: requiredText(API_LIMITS.maxTitleChars, "Title"),
  description: requiredText(API_LIMITS.maxDescriptionChars, "Description"),
  location: z
    .string()
    .trim()
    .max(API_LIMITS.maxLocationChars, "Location is too long")
    .default(""),
  category: categorySchema.nullish(),
  reportedAt: z.string().datetime({ offset: true }).optional(),
  hasImage: z.boolean().optional(),
  confirmations: z.number().int().min(0).max(1000).optional(),
  reporterId: z.string().max(100).nullish(),
});

/** One existing issue supplied for duplicate comparison. */
export const existingIssueSchema = z.object({
  id: z.string().min(1),
  title: z.string().trim().max(API_LIMITS.maxTitleChars).default(""),
  description: z.string().trim().max(API_LIMITS.maxDescriptionChars).default(""),
  location: z.string().trim().max(API_LIMITS.maxLocationChars).default(""),
  category: categorySchema,
  status: statusSchema,
  priority: prioritySchema.optional(),
  reportedAt: z.string(),
  duplicateOf: z.string().nullish(),
  reporterId: z.string().max(100).nullish(),
});

/** POST /api/ai/analyze */
export const analyzeRequestSchema = z.object({
  issue: issueInputSchema,
  existingIssues: z
    .array(existingIssueSchema)
    .max(
      API_LIMITS.maxCandidateIssues,
      `At most ${API_LIMITS.maxCandidateIssues} existing issues may be compared in one request`,
    )
    .default([]),
  /** Set false to demonstrate the rule-based fallback on demand. */
  useLlm: z.boolean().optional(),
});

/** POST /api/ai/categorize */
export const categorizeRequestSchema = z.object({
  issue: issueInputSchema,
  useLlm: z.boolean().optional(),
});

/** POST /api/ai/duplicates */
export const duplicatesRequestSchema = z.object({
  issue: issueInputSchema,
  existingIssues: z
    .array(existingIssueSchema)
    .max(API_LIMITS.maxCandidateIssues)
    .default([]),
  maxMatches: z.number().int().min(1).max(20).optional(),
});

/** POST /api/ai/priority */
export const priorityRequestSchema = z.object({
  issue: issueInputSchema,
  history: z.array(existingIssueSchema).max(API_LIMITS.maxCandidateIssues).default([]),
});

/** One issue row for the analytics engine. */
export const insightsRowSchema = z.object({
  id: z.string().min(1),
  title: z.string().trim().max(API_LIMITS.maxTitleChars).default(""),
  category: categorySchema,
  location: z.string().trim().max(API_LIMITS.maxLocationChars).default(""),
  status: statusSchema,
  priority: prioritySchema,
  department: departmentSchema.nullish(),
  reportedAt: z.string(),
  resolvedAt: z.string().nullish(),
  duplicateOf: z.string().nullish(),
});

/** POST /api/ai/insights */
export const insightsRequestSchema = z.object({
  issues: z
    .array(insightsRowSchema)
    .max(
      API_LIMITS.maxInsightRows,
      `At most ${API_LIMITS.maxInsightRows} rows may be analysed in one request`,
    ),
});

export type AnalyzeRequest = z.infer<typeof analyzeRequestSchema>;
export type CategorizeRequest = z.infer<typeof categorizeRequestSchema>;
export type DuplicatesRequest = z.infer<typeof duplicatesRequestSchema>;
export type PriorityRequest = z.infer<typeof priorityRequestSchema>;
export type InsightsRequest = z.infer<typeof insightsRequestSchema>;

/** Flatten a Zod error into a field -> message map the UI can show inline. */
export function formatZodError(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const path = issue.path.join(".") || "_";
    if (!out[path]) out[path] = issue.message;
  }
  return out;
}
