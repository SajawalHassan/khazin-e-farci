import { and, eq, sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { customPhotoDrafts, customSubmissions } from "@/lib/db/schema";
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

export type CustomPhotoDraftRow = {
  id: string;
  userId: string;
  translationPaid: boolean;
  status: string;
  leaseExpiresAt: Date | null;
};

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
  createPhotoDraft(input: { id: string; userId: string }): Promise<void>;
  getPhotoDraft(id: string, userId: string): Promise<CustomPhotoDraftRow | null>;
  claimPhotoDraft(id: string, userId: string, leaseMs: number): Promise<boolean>;
  releasePhotoDraft(id: string, userId: string): Promise<void>;
  deletePhotoDraft(id: string, userId: string): Promise<void>;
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

  async createPhotoDraft(input) {
    await db.insert(customPhotoDrafts).values({
      id: input.id,
      userId: input.userId,
      translationPaid: true,
      status: "draft",
    });
  },

  async getPhotoDraft(id, userId) {
    const rows = await db
      .select({
        id: customPhotoDrafts.id,
        userId: customPhotoDrafts.userId,
        translationPaid: customPhotoDrafts.translationPaid,
        status: customPhotoDrafts.status,
        leaseExpiresAt: customPhotoDrafts.leaseExpiresAt,
      })
      .from(customPhotoDrafts)
      .where(and(eq(customPhotoDrafts.id, id), eq(customPhotoDrafts.userId, userId)))
      .limit(1);
    return rows[0] ?? null;
  },

  async claimPhotoDraft(id, userId, leaseMs) {
    const rows = await db.execute(sql`
      update custom_photo_drafts
      set status = 'pending',
          lease_expires_at = now() + (${leaseMs} * interval '1 millisecond'),
          updated_at = now()
      where id = ${id}
        and user_id = ${userId}
        and translation_paid = true
        and (
          status = 'draft'
          or (status = 'pending' and (lease_expires_at is null or lease_expires_at <= now()))
        )
      returning id
    `);
    return (rows as unknown as Array<unknown>).length > 0;
  },

  async releasePhotoDraft(id, userId) {
    await db
      .update(customPhotoDrafts)
      .set({ status: "draft", leaseExpiresAt: null, updatedAt: new Date() })
      .where(
        and(
          eq(customPhotoDrafts.id, id),
          eq(customPhotoDrafts.userId, userId),
          eq(customPhotoDrafts.status, "pending"),
        ),
      );
  },

  async deletePhotoDraft(id, userId) {
    await db
      .delete(customPhotoDrafts)
      .where(and(eq(customPhotoDrafts.id, id), eq(customPhotoDrafts.userId, userId)));
  },
};
