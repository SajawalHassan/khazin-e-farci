import { z } from "zod";
import { TranslationQuotaSchema } from "@/lib/translations/schema";
import {
  MAX_CUSTOM_TEXT_INPUT_CHARS,
  MAX_TRANSCRIPTION_CHARS,
  REPORT_DETAILS_MAX_LENGTH,
  REPORT_REASONS,
} from "./config";

export const VisibilitySchema = z.enum(["private", "public"]);
export type Visibility = z.infer<typeof VisibilitySchema>;

export const SourceTypeSchema = z.enum(["text", "photo"]);
export type SourceType = z.infer<typeof SourceTypeSchema>;

export const ReactionSchema = z.enum(["like", "dislike"]);
export type Reaction = z.infer<typeof ReactionSchema>;

export const ReportReasonSchema = z.enum(REPORT_REASONS);
export type ReportReasonValue = z.infer<typeof ReportReasonSchema>;

export const SubmissionIdSchema = z.uuid();

export const CustomTextTranslationRequestSchema = z.object({
  sourceType: z.literal("text"),
  text: z.string().trim().min(1).max(MAX_CUSTOM_TEXT_INPUT_CHARS),
  visibility: VisibilitySchema,
});
export type CustomTextTranslationRequest = z.infer<typeof CustomTextTranslationRequestSchema>;

export const CustomPhotoTranslationRequestSchema = z.object({
  sourceType: z.literal("photo"),
  draftId: z.string().trim().min(1).max(80),
  text: z.string().trim().min(1).max(MAX_CUSTOM_TEXT_INPUT_CHARS),
  visibility: VisibilitySchema,
});
export type CustomPhotoTranslationRequest = z.infer<typeof CustomPhotoTranslationRequestSchema>;

export const CustomTranslationRequestSchema = z.discriminatedUnion("sourceType", [
  CustomTextTranslationRequestSchema,
  CustomPhotoTranslationRequestSchema,
]);
export type CustomTranslationRequest = z.infer<typeof CustomTranslationRequestSchema>;

export const GeminiCustomTranslationResponseSchema = z.object({
  appropriate: z.boolean(),
  rejectionReason: z.string().trim().max(500).optional(),
  summary: z.string().trim().max(3000).optional(),
  couplets: z
    .array(
      z.object({
        key: z.string().trim().min(1),
        lines: z.array(z.string().trim().min(1)).min(1),
        summary: z.string().trim().max(3000).optional(),
      }),
    )
    .min(1)
    .optional(),
});
export type GeminiCustomTranslationResponse = z.infer<typeof GeminiCustomTranslationResponseSchema>;

export const TranscriptionResponseSchema = z.object({
  hasPersianText: z.boolean(),
  text: z.string().max(MAX_TRANSCRIPTION_CHARS),
});
export type TranscriptionResponse = z.infer<typeof TranscriptionResponseSchema>;

export const ReactionRequestSchema = z.object({
  submissionId: SubmissionIdSchema,
  reaction: ReactionSchema.nullable(),
});

export const ReportRequestSchema = z
  .object({
    submissionId: SubmissionIdSchema,
    reason: ReportReasonSchema,
    details: z.string().trim().max(REPORT_DETAILS_MAX_LENGTH).optional(),
  })
  .superRefine((value, ctx) => {
    if (value.reason === "other" && (!value.details || value.details.length === 0)) {
      ctx.addIssue({ code: "custom", message: "details_required", path: ["details"] });
    }
  });

export const VisibilityUpdateSchema = z.object({
  submissionId: SubmissionIdSchema,
  visibility: VisibilitySchema,
});

export const NotificationIdSchema = z.uuid();
export const ReportIdSchema = z.uuid();

const CustomFailureSchema = z.object({
  status: z.literal("failed"),
  error: z.string(),
  retryable: z.boolean(),
  quota: TranslationQuotaSchema.optional(),
  limitWindow: z.enum(["minute", "day"]).optional(),
  retryAfterSeconds: z.number().int().positive().optional(),
});

export const CustomTranslationResultSchema = z.union([
  z.object({
    status: z.literal("ready"),
    submissionId: z.uuid(),
    visibility: VisibilitySchema,
    model: z.string().optional(),
    quota: TranslationQuotaSchema.optional(),
  }),
  CustomFailureSchema,
]);
export type CustomTranslationResult = z.infer<typeof CustomTranslationResultSchema>;

export const CustomTranscriptionResultSchema = z.union([
  z.object({
    status: z.literal("ready"),
    draftId: z.string().min(1),
    text: z.string(),
    model: z.string().optional(),
    quota: TranslationQuotaSchema.optional(),
  }),
  CustomFailureSchema,
]);
export type CustomTranscriptionResult = z.infer<typeof CustomTranscriptionResultSchema>;

export const AdminReportDecisionSchema = z.enum(["remove", "dismiss"]);

export type CommunityActionError =
  | "unauthenticated"
  | "forbidden"
  | "invalid"
  | "not_found"
  | "not_public"
  | "own_submission"
  | "already_reported"
  | "details_required"
  | "admin_only"
  | "failed";

export type CommunityActionResult =
  | {
      ok: true;
      reaction?: Reaction | null;
      likes?: number;
      dislikes?: number;
      reported?: boolean;
      visibility?: Visibility;
    }
  | { ok: false; error: CommunityActionError };
