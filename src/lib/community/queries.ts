import { and, desc, eq, ne, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { connection } from "next/server";
import { db } from "@/lib/db/client";
import { authUsers, customSubmissions, notifications, submissionReports, submissionReactions } from "@/lib/db/schema";
import { COMMUNITY_PAGE_SIZE, NOTIFICATIONS_LIMIT } from "./config";

const likeCountSql = sql<number>`(select count(*)::int from submission_reactions sr where sr.submission_id = ${customSubmissions.id} and sr.reaction = 'like')`;
const dislikeCountSql = sql<number>`(select count(*)::int from submission_reactions sr where sr.submission_id = ${customSubmissions.id} and sr.reaction = 'dislike')`;

export type CommunitySubmissionView = {
  id: string;
  userId: string;
  sourceType: string;
  visibility: string;
  moderationStatus: string;
  sourceUnits: unknown;
  translationBody: unknown;
  provider: string;
  modelVersion: string | null;
  promptVersion: string | null;
  glossaryVersion: string | null;
  isMachineLabeled: boolean;
  removedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  authorName: string | null;
  authorImage: string | null;
  likes: number;
  dislikes: number;
};

export type CommunitySubmissionDetailView = CommunitySubmissionView & {
  vocabularyBody: unknown;
};

export type CommunityGalleryPage = {
  items: CommunitySubmissionView[];
  total: number;
  page: number;
  pageCount: number;
};

export async function getCommunitySubmissions(
  page: number,
  pageSize = COMMUNITY_PAGE_SIZE,
): Promise<CommunityGalleryPage> {
  await connection();
  const safePage = Number.isInteger(page) && page > 0 ? page : 1;
  const where = and(
    eq(customSubmissions.visibility, "public"),
    eq(customSubmissions.moderationStatus, "visible"),
  );
  const [items, totals] = await Promise.all([
    db
      .select({
        id: customSubmissions.id,
        userId: customSubmissions.userId,
        sourceType: customSubmissions.sourceType,
        visibility: customSubmissions.visibility,
        moderationStatus: customSubmissions.moderationStatus,
        sourceUnits: customSubmissions.sourceUnits,
        translationBody: customSubmissions.translationBody,
        provider: customSubmissions.provider,
        modelVersion: customSubmissions.modelVersion,
        promptVersion: customSubmissions.promptVersion,
        glossaryVersion: customSubmissions.glossaryVersion,
        isMachineLabeled: customSubmissions.isMachineLabeled,
        removedAt: customSubmissions.removedAt,
        createdAt: customSubmissions.createdAt,
        updatedAt: customSubmissions.updatedAt,
        authorName: authUsers.name,
        authorImage: authUsers.image,
        likes: likeCountSql,
        dislikes: dislikeCountSql,
      })
      .from(customSubmissions)
      .leftJoin(authUsers, eq(authUsers.id, customSubmissions.userId))
      .where(where)
      .orderBy(desc(customSubmissions.createdAt), desc(customSubmissions.id))
      .limit(pageSize)
      .offset((safePage - 1) * pageSize),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(customSubmissions)
      .where(where),
  ]);
  const total = Number(totals[0]?.count ?? 0);
  return {
    items: items.map((row) => ({ ...row, likes: Number(row.likes), dislikes: Number(row.dislikes) })),
    total,
    page: safePage,
    pageCount: Math.max(1, Math.ceil(total / pageSize)),
  };
}

export async function getCommunitySubmissionById(
  id: string,
): Promise<CommunitySubmissionDetailView | null> {
  await connection();
  const rows = await db
    .select({
      id: customSubmissions.id,
      userId: customSubmissions.userId,
      sourceType: customSubmissions.sourceType,
      visibility: customSubmissions.visibility,
      moderationStatus: customSubmissions.moderationStatus,
      sourceUnits: customSubmissions.sourceUnits,
      translationBody: customSubmissions.translationBody,
      vocabularyBody: customSubmissions.vocabularyBody,
      provider: customSubmissions.provider,
      modelVersion: customSubmissions.modelVersion,
      promptVersion: customSubmissions.promptVersion,
      glossaryVersion: customSubmissions.glossaryVersion,
      isMachineLabeled: customSubmissions.isMachineLabeled,
      removedAt: customSubmissions.removedAt,
      createdAt: customSubmissions.createdAt,
      updatedAt: customSubmissions.updatedAt,
      authorName: authUsers.name,
      authorImage: authUsers.image,
      likes: likeCountSql,
      dislikes: dislikeCountSql,
    })
    .from(customSubmissions)
    .leftJoin(authUsers, eq(authUsers.id, customSubmissions.userId))
    .where(eq(customSubmissions.id, id))
    .limit(1);
  const row = rows[0];
  if (!row) return null;
  return { ...row, likes: Number(row.likes), dislikes: Number(row.dislikes) };
}

export async function getSubmissionViewerState(
  submissionId: string,
  userId: string,
): Promise<{ reaction: "like" | "dislike" | null; reported: boolean }> {
  await connection();
  const [reactionRows, reportRows] = await Promise.all([
    db
      .select({ reaction: submissionReactions.reaction })
      .from(submissionReactions)
      .where(
        and(
          eq(submissionReactions.submissionId, submissionId),
          eq(submissionReactions.userId, userId),
        ),
      )
      .limit(1),
    db
      .select({ id: submissionReports.id })
      .from(submissionReports)
      .where(
        and(
          eq(submissionReports.submissionId, submissionId),
          eq(submissionReports.reporterId, userId),
        ),
      )
      .limit(1),
  ]);
  const reaction = reactionRows[0]?.reaction;
  return {
    reaction: reaction === "like" || reaction === "dislike" ? reaction : null,
    reported: reportRows.length > 0,
  };
}

export async function getOwnerSubmissions(userId: string): Promise<CommunitySubmissionView[]> {
  await connection();
  const rows = await db
    .select({
      id: customSubmissions.id,
      userId: customSubmissions.userId,
      sourceType: customSubmissions.sourceType,
      visibility: customSubmissions.visibility,
      moderationStatus: customSubmissions.moderationStatus,
      sourceUnits: customSubmissions.sourceUnits,
      translationBody: customSubmissions.translationBody,
      provider: customSubmissions.provider,
      modelVersion: customSubmissions.modelVersion,
      promptVersion: customSubmissions.promptVersion,
      glossaryVersion: customSubmissions.glossaryVersion,
      isMachineLabeled: customSubmissions.isMachineLabeled,
      removedAt: customSubmissions.removedAt,
      createdAt: customSubmissions.createdAt,
      updatedAt: customSubmissions.updatedAt,
      authorName: authUsers.name,
      authorImage: authUsers.image,
      likes: likeCountSql,
      dislikes: dislikeCountSql,
    })
    .from(customSubmissions)
    .leftJoin(authUsers, eq(authUsers.id, customSubmissions.userId))
    .where(eq(customSubmissions.userId, userId))
    .orderBy(desc(customSubmissions.createdAt), desc(customSubmissions.id));
  return rows.map((row) => ({ ...row, likes: Number(row.likes), dislikes: Number(row.dislikes) }));
}

export async function getSubmissionCounts(
  submissionId: string,
): Promise<{ likes: number; dislikes: number }> {
  await connection();
  const rows = await db
    .select({
      likes: sql<number>`count(*) filter (where ${submissionReactions.reaction} = 'like')::int`,
      dislikes: sql<number>`count(*) filter (where ${submissionReactions.reaction} = 'dislike')::int`,
    })
    .from(submissionReactions)
    .where(eq(submissionReactions.submissionId, submissionId));
  return {
    likes: Number(rows[0]?.likes ?? 0),
    dislikes: Number(rows[0]?.dislikes ?? 0),
  };
}

export async function getUnreadNotificationCount(userId: string): Promise<number> {
  await connection();
  const rows = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(notifications)
    .where(and(eq(notifications.userId, userId), sql`${notifications.readAt} is null`));
  return Number(rows[0]?.count ?? 0);
}

export type NotificationView = {
  id: string;
  type: string;
  actorId: string | null;
  actorName: string | null;
  actorImage: string | null;
  submissionId: string | null;
  submissionSourceUnits: unknown;
  submissionTranslationBody: unknown;
  reportId: string | null;
  readAt: Date | null;
  createdAt: Date;
};

export async function getNotifications(
  userId: string,
  limit = NOTIFICATIONS_LIMIT,
): Promise<NotificationView[]> {
  await connection();
  const actor = alias(authUsers, "actor");
  return db
    .select({
      id: notifications.id,
      type: notifications.type,
      actorId: notifications.actorId,
      actorName: actor.name,
      actorImage: actor.image,
      submissionId: notifications.submissionId,
      submissionSourceUnits: customSubmissions.sourceUnits,
      submissionTranslationBody: customSubmissions.translationBody,
      reportId: notifications.reportId,
      readAt: notifications.readAt,
      createdAt: notifications.createdAt,
    })
    .from(notifications)
    .leftJoin(actor, eq(actor.id, notifications.actorId))
    .leftJoin(customSubmissions, eq(customSubmissions.id, notifications.submissionId))
    .where(eq(notifications.userId, userId))
    .orderBy(desc(notifications.createdAt), desc(notifications.id))
    .limit(limit);
}

export type AdminReportView = {
  reportId: string;
  submissionId: string;
  reason: string;
  details: string | null;
  status: string;
  createdAt: Date;
  resolvedAt: Date | null;
  reporterId: string;
  reporterName: string | null;
  reporterEmail: string | null;
  submissionSourceUnits: unknown;
  submissionTranslationBody: unknown;
  submissionVisibility: string;
  submissionModerationStatus: string;
  submissionCreatedAt: Date;
  submissionAuthorId: string;
  authorName: string | null;
  authorEmail: string | null;
};

async function listAdminReports(status: "open" | "handled"): Promise<AdminReportView[]> {
  const author = alias(authUsers, "author");
  const reporter = alias(authUsers, "reporter");
  const where = status === "open" ? eq(submissionReports.status, "open") : ne(submissionReports.status, "open");
  const order = status === "open" ? submissionReports.createdAt : desc(submissionReports.resolvedAt);
  return db
    .select({
      reportId: submissionReports.id,
      submissionId: submissionReports.submissionId,
      reason: submissionReports.reason,
      details: submissionReports.details,
      status: submissionReports.status,
      createdAt: submissionReports.createdAt,
      resolvedAt: submissionReports.resolvedAt,
      reporterId: submissionReports.reporterId,
      reporterName: reporter.name,
      reporterEmail: reporter.email,
      submissionSourceUnits: customSubmissions.sourceUnits,
      submissionTranslationBody: customSubmissions.translationBody,
      submissionVisibility: customSubmissions.visibility,
      submissionModerationStatus: customSubmissions.moderationStatus,
      submissionCreatedAt: customSubmissions.createdAt,
      submissionAuthorId: customSubmissions.userId,
      authorName: author.name,
      authorEmail: author.email,
    })
    .from(submissionReports)
    .innerJoin(customSubmissions, eq(customSubmissions.id, submissionReports.submissionId))
    .leftJoin(author, eq(author.id, customSubmissions.userId))
    .leftJoin(reporter, eq(reporter.id, submissionReports.reporterId))
    .where(where)
    .orderBy(order)
    .limit(100);
}

export async function getAdminReports(): Promise<{ open: AdminReportView[]; handled: AdminReportView[] }> {
  await connection();
  const [open, handled] = await Promise.all([listAdminReports("open"), listAdminReports("handled")]);
  return { open, handled };
}
