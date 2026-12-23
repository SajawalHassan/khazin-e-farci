import { z } from "zod";

export const SummarySourceSchema = z.enum(["ganjoor_summary_translated", "generated_from_poem"]);
export type SummarySource = z.infer<typeof SummarySourceSchema>;

/** Array form from the model avoids dynamic-key constraints in structured JSON output. */
export const GeminiTranslationResponseSchema = z.object({
  summary: z.string().trim().min(1).max(3000),
  couplets: z.array(
    z.object({
      key: z.string().trim().min(1),
      lines: z.array(z.string().trim().min(1)).min(1),
    }),
  ).min(1),
});
export type GeminiTranslationResponse = z.infer<typeof GeminiTranslationResponseSchema>;

export const StoredTranslationUnitSchema = z.object({
  lines: z.array(z.string().trim().min(1)).min(1),
});

export const StoredTranslationBodySchema = z.object({
  schemaVersion: z.number().int().positive(),
  summary: z.string().trim().min(1),
  summarySource: SummarySourceSchema,
  units: z.record(z.string(), StoredTranslationUnitSchema),
});
export type StoredTranslationBody = z.infer<typeof StoredTranslationBodySchema>;

export const TranslationRequestSchema = z.object({
  poemId: z.number().int().positive(),
});
export type TranslationRequest = z.infer<typeof TranslationRequestSchema>;

export const TranslationResponseSchema = z.object({
  status: z.enum(["ready", "pending", "failed"]),
  summary: z.string().nullable().optional(),
  summarySource: SummarySourceSchema.nullable().optional(),
  units: z.record(z.string(), StoredTranslationUnitSchema).nullable().optional(),
  model: z.string().nullable().optional(),
  error: z.string().nullable().optional(),
  retryable: z.boolean().optional(),
});
export type TranslationResponse = z.infer<typeof TranslationResponseSchema>;
