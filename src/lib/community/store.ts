import { eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { customSubmissions } from "@/lib/db/schema";
import type { CreditRateLimitStore } from "@/lib/translations/rate-limit";
import {
  consumeRateLimitCostRow,
  consumeRateLimitRow,
  readRateLimitRow,
  refundRateLimitRow,
} from "@/lib/translations/rate-limit-store";
import type { StoredTranslationBody } from "@/lib/translations/schema";
import type { CustomVocabularyBody } from "@/lib/vocab/schema";
import type { CustomSourceUnit } from "./parser";
import type { SourceType, Visibility } from "./schema";

export type CreateCustomSubmissionInput = {
  userId: string;
  sourceType: SourceType;
  visibility: Visibility;
  sourceUnits: CustomSourceUnit[];
  translationBody: StoredTranslationBody;
  provider: string;
  modelVersion: string;
  promptVersion: string;
  glossaryVersion: string;
};

export interface CommunityStore extends CreditRateLimitStore {
  createSubmission(input: CreateCustomSubmissionInput): Promise<string>;
  updateSubmissionVocabulary(
    submissionId: string,
    vocabularyBody: CustomVocabularyBody,
  ): Promise<void>;
}

export const pgCommunityStore: CommunityStore = {
  async consumeRateLimit(bucketType, bucketKey, windowMs, limit) {
    return consumeRateLimitRow(bucketType, bucketKey, windowMs, limit);
  },

  async getRateLimitState(bucketType, bucketKey) {
    return readRateLimitRow(bucketType, bucketKey);
  },

  async consumeRateLimitCost(bucketType, bucketKey, windowMs, limit, cost) {
    return consumeRateLimitCostRow(bucketType, bucketKey, windowMs, limit, cost);
  },

  async refundRateLimit(bucketType, bucketKey, windowMs, cost) {
    await refundRateLimitRow(bucketType, bucketKey, windowMs, cost);
  },

  async createSubmission(input) {
    const rows = await db
      .insert(customSubmissions)
      .values({
        userId: input.userId,
        sourceType: input.sourceType,
        visibility: input.visibility,
        moderationStatus: "visible",
        sourceUnits: input.sourceUnits,
        translationBody: input.translationBody,
        provider: input.provider,
        modelVersion: input.modelVersion,
        promptVersion: input.promptVersion,
        glossaryVersion: input.glossaryVersion,
        isMachineLabeled: true,
      })
      .returning({ id: customSubmissions.id });
    const id = rows[0]?.id;
    if (!id) throw new Error("Custom submission insert returned no id");
    return id;
  },

  async updateSubmissionVocabulary(submissionId, vocabularyBody) {
    await db
      .update(customSubmissions)
      .set({ vocabularyBody, updatedAt: new Date() })
      .where(eq(customSubmissions.id, submissionId));
  },
};