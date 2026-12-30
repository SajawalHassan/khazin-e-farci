import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/lib/db/client";
import {
  customSubmissions,
  notifications,
  submissionReactions,
  submissionReports,
} from "@/lib/db/schema";
import type { Reaction, ReportReasonValue, Visibility } from "./schema";

function isUniqueViolation(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const record = error as { code?: unknown; cause?: unknown };
  if (record.code === "23505") return true;
  const cause = record.cause;
  if (cause && typeof cause === "object" && (cause as { code?: unknown }).code === "23505") {
    return true;
  }
  return false;
}

async function deleteLikeNotification(
  authorId: string,
  actorId: string,
  submissionId: string,
): Promise<void> {
  await db
    .delete(notifications)
    .where(
      and(
        eq(notifications.userId, authorId),
        eq(notifications.actorId, actorId),
        eq(notifications.submissionId, submissionId),
        eq(notifications.type, "like"),
      ),
    );
}

export async function toggleReactionRow(
  submissionId: string,
  actorId: string,
  authorId: string,
  reaction: Reaction,
): Promise<{ reaction: Reaction | null }> {
  const existing = await db
    .select({ reaction: submissionReactions.reaction })
    .from(submissionReactions)
    .where(
      and(
        eq(submissionReactions.submissionId, submissionId),
        eq(submissionReactions.userId, actorId),
      ),
    )
    .limit(1);
  const current = existing[0]?.reaction;

  if (current === reaction) {
    await db
      .delete(submissionReactions)
      .where(
        and(
          eq(submissionReactions.submissionId, submissionId),
          eq(submissionReactions.userId, actorId),
        ),
      );
    if (reaction === "like") {
      await deleteLikeNotification(authorId, actorId, submissionId);
    }
    return { reaction: null };
  }

  const now = new Date();
  await db
    .insert(submissionReactions)
    .values({ submissionId, userId: actorId, reaction, createdAt: now, updatedAt: now })
    .onConflictDoUpdate({
      target: [submissionReactions.submissionId, submissionReactions.userId],
      set: { reaction, updatedAt: now },
    });

  if (reaction === "like") {
    await db
      .insert(notifications)
      .values({
        userId: authorId,
        actorId,
        type: "like",
        submissionId,
      })
      .onConflictDoNothing();
  } else {
    await deleteLikeNotification(authorId, actorId, submissionId);
  }
  return { reaction };
}

export async function setSubmissionVisibilityRow(
  submissionId: string,
  userId: string,
  visibility: Visibility,
): Promise<boolean> {
  const rows = await db
    .update(customSubmissions)
    .set({ visibility, updatedAt: new Date() })
    .where(and(eq(customSubmissions.id, submissionId), eq(customSubmissions.userId, userId)))
    .returning({ id: customSubmissions.id });
  return rows.length > 0;
}

export async function deleteSubmissionRow(submissionId: string, userId: string): Promise<boolean> {
  const rows = await db
    .delete(customSubmissions)
    .where(and(eq(customSubmissions.id, submissionId), eq(customSubmissions.userId, userId)))
    .returning({ id: customSubmissions.id });
  return rows.length > 0;
}

export async function createReportRow(input: {
  submissionId: string;
  reporterId: string;
  reason: ReportReasonValue;
  details: string | null;
}): Promise<"created" | "duplicate"> {
  try {
    await db.insert(submissionReports).values(input);
    return "created";
  } catch (error) {
    if (isUniqueViolation(error)) return "duplicate";
    throw error;
  }
}

export async function markNotificationReadRow(
  notificationId: string,
  userId: string,
): Promise<boolean> {
  const rows = await db
    .update(notifications)
    .set({ readAt: new Date() })
    .where(
      and(
        eq(notifications.id, notificationId),
        eq(notifications.userId, userId),
        isNull(notifications.readAt),
      ),
    )
    .returning({ id: notifications.id });
  return rows.length > 0;
}

export async function markAllNotificationsReadRows(userId: string): Promise<void> {
  await db
    .update(notifications)
    .set({ readAt: new Date() })
    .where(and(eq(notifications.userId, userId), isNull(notifications.readAt)));
}

export async function dismissReportRow(reportId: string, adminId: string): Promise<boolean> {
  const rows = await db
    .update(submissionReports)
    .set({ status: "dismissed", resolvedAt: new Date(), resolvedBy: adminId })
    .where(and(eq(submissionReports.id, reportId), eq(submissionReports.status, "open")))
    .returning({ id: submissionReports.id });
  return rows.length > 0;
}

/** Marks the submission and all of its open reports resolved; returns the submission id. */
export async function removeReportedSubmissionRow(
  reportId: string,
  adminId: string,
): Promise<string | null> {
  return db.transaction(async (tx) => {
    const reportRows = await tx
      .select()
      .from(submissionReports)
      .where(and(eq(submissionReports.id, reportId), eq(submissionReports.status, "open")))
      .limit(1);
    const report = reportRows[0];
    if (!report) return null;

    const submissionRows = await tx
      .select()
      .from(customSubmissions)
      .where(eq(customSubmissions.id, report.submissionId))
      .limit(1);
    const submission = submissionRows[0];
    if (!submission) return null;

    const openReports = await tx
      .select({ id: submissionReports.id, reporterId: submissionReports.reporterId })
      .from(submissionReports)
      .where(
        and(
          eq(submissionReports.submissionId, submission.id),
          eq(submissionReports.status, "open"),
        ),
      );

    const now = new Date();
    const wasVisible = submission.moderationStatus !== "removed";
    await tx
      .update(customSubmissions)
      .set({
        moderationStatus: "removed",
        removedAt: submission.removedAt ?? now,
        updatedAt: now,
      })
      .where(eq(customSubmissions.id, submission.id));
    await tx
      .update(submissionReports)
      .set({ status: "resolved", resolvedAt: now, resolvedBy: adminId })
      .where(
        and(
          eq(submissionReports.submissionId, submission.id),
          eq(submissionReports.status, "open"),
        ),
      );

    if (wasVisible) {
      await tx.insert(notifications).values({
        userId: submission.userId,
        actorId: adminId,
        type: "submission_removed",
        submissionId: submission.id,
      });
    }
    for (const openReport of openReports) {
      await tx.insert(notifications).values({
        userId: openReport.reporterId,
        actorId: null,
        type: "report_resolved",
        submissionId: submission.id,
        reportId: openReport.id,
      });
    }
    return submission.id;
  });
}
