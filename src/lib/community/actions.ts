"use server";

import { revalidatePath } from "next/cache";
import { isAdminEmail } from "@/lib/auth/admin";
import { getViewer } from "@/lib/auth/session";
import type { Locale } from "@/lib/i18n";
import { LocaleSchema } from "@/lib/account/schema";
import {
  AdminReportDecisionSchema,
  NotificationIdSchema,
  ReactionSchema,
  ReportIdSchema,
  ReportRequestSchema,
  SubmissionIdSchema,
  VisibilitySchema,
  type CommunityActionError,
  type CommunityActionResult,
} from "./schema";
import { getCommunitySubmissionById, getSubmissionCounts } from "./queries";
import {
  createReportRow,
  deleteSubmissionRow,
  dismissReportRow,
  markAllNotificationsReadRows,
  markNotificationReadRow,
  removeReportedSubmissionRow,
  setSubmissionVisibilityRow,
  toggleReactionRow,
} from "./mutations";

function fail(error: CommunityActionError): CommunityActionResult {
  return { ok: false, error };
}

function logFailure(action: string, error: unknown) {
  console.error(`Community action failed: ${action}`, error);
}

function revalidateCommunity(lang: Locale, submissionId?: string) {
  revalidatePath(`/${lang}/community`);
  if (submissionId) revalidatePath(`/${lang}/community/${submissionId}`);
  revalidatePath(`/${lang}/profile`);
  revalidatePath(`/${lang}/notifications`);
}

async function parseLang(langInput: string): Promise<Locale | null> {
  const parsed = LocaleSchema.safeParse(langInput);
  return parsed.success ? parsed.data : null;
}

export async function setSubmissionReaction(
  langInput: string,
  submissionIdInput: string,
  reactionInput: string,
): Promise<CommunityActionResult> {
  const viewer = await getViewer();
  if (!viewer) return fail("unauthenticated");
  const lang = await parseLang(langInput);
  const submissionId = SubmissionIdSchema.safeParse(submissionIdInput);
  const reaction = ReactionSchema.safeParse(reactionInput);
  if (!lang || !submissionId.success || !reaction.success) return fail("invalid");

  try {
    const submission = await getCommunitySubmissionById(submissionId.data);
    if (!submission) return fail("not_found");
    if (submission.visibility !== "public" || submission.moderationStatus !== "visible") {
      return fail("not_public");
    }
    if (submission.userId === viewer.userId) return fail("own_submission");
    const result = await toggleReactionRow(
      submission.id,
      viewer.userId,
      submission.userId,
      reaction.data,
    );
    const counts = await getSubmissionCounts(submission.id);
    revalidateCommunity(lang, submission.id);
    return {
      ok: true,
      reaction: result.reaction,
      likes: counts.likes,
      dislikes: counts.dislikes,
    };
  } catch (error) {
    logFailure("setSubmissionReaction", error);
    return fail("failed");
  }
}

export async function updateSubmissionVisibility(
  langInput: string,
  submissionIdInput: string,
  visibilityInput: string,
): Promise<CommunityActionResult> {
  const viewer = await getViewer();
  if (!viewer) return fail("unauthenticated");
  const lang = await parseLang(langInput);
  const submissionId = SubmissionIdSchema.safeParse(submissionIdInput);
  const visibility = VisibilitySchema.safeParse(visibilityInput);
  if (!lang || !submissionId.success || !visibility.success) return fail("invalid");

  try {
    const updated = await setSubmissionVisibilityRow(
      submissionId.data,
      viewer.userId,
      visibility.data,
    );
    if (!updated) return fail("not_found");
    revalidateCommunity(lang, submissionId.data);
    return { ok: true, visibility: visibility.data };
  } catch (error) {
    logFailure("updateSubmissionVisibility", error);
    return fail("failed");
  }
}

export async function deleteSubmission(
  langInput: string,
  submissionIdInput: string,
): Promise<CommunityActionResult> {
  const viewer = await getViewer();
  if (!viewer) return fail("unauthenticated");
  const lang = await parseLang(langInput);
  const submissionId = SubmissionIdSchema.safeParse(submissionIdInput);
  if (!lang || !submissionId.success) return fail("invalid");

  try {
    const deleted = await deleteSubmissionRow(submissionId.data, viewer.userId);
    if (!deleted) return fail("not_found");
    revalidateCommunity(lang, submissionId.data);
    revalidatePath(`/${lang}/community/${submissionId.data}`);
    return { ok: true };
  } catch (error) {
    logFailure("deleteSubmission", error);
    return fail("failed");
  }
}

export async function reportSubmission(
  langInput: string,
  submissionIdInput: string,
  reasonInput: string,
  detailsInput: string,
): Promise<CommunityActionResult> {
  const viewer = await getViewer();
  if (!viewer) return fail("unauthenticated");
  const lang = await parseLang(langInput);
  if (!lang) return fail("invalid");
  const rawDetails = typeof detailsInput === "string" ? detailsInput.trim() : "";
  const parsed = ReportRequestSchema.safeParse({
    submissionId: submissionIdInput,
    reason: reasonInput,
    details: rawDetails.length > 0 ? rawDetails : undefined,
  });
  if (!parsed.success) {
    if (reasonInput === "other" && rawDetails.length === 0) return fail("details_required");
    return fail("invalid");
  }

  try {
    const submission = await getCommunitySubmissionById(parsed.data.submissionId);
    if (!submission) return fail("not_found");
    if (submission.visibility !== "public" || submission.moderationStatus !== "visible") {
      return fail("not_public");
    }
    if (submission.userId === viewer.userId) return fail("own_submission");
    const created = await createReportRow({
      submissionId: submission.id,
      reporterId: viewer.userId,
      reason: parsed.data.reason,
      details: parsed.data.details ?? null,
    });
    if (created === "duplicate") return fail("already_reported");
    revalidatePath(`/${lang}/admin/reports`);
    return { ok: true, reported: true };
  } catch (error) {
    logFailure("reportSubmission", error);
    return fail("failed");
  }
}

export async function markNotificationRead(
  langInput: string,
  notificationIdInput: string,
): Promise<CommunityActionResult> {
  const viewer = await getViewer();
  if (!viewer) return fail("unauthenticated");
  const lang = await parseLang(langInput);
  const notificationId = NotificationIdSchema.safeParse(notificationIdInput);
  if (!lang || !notificationId.success) return fail("invalid");
  try {
    await markNotificationReadRow(notificationId.data, viewer.userId);
    revalidatePath(`/${lang}/notifications`);
    return { ok: true };
  } catch (error) {
    logFailure("markNotificationRead", error);
    return fail("failed");
  }
}

export async function markAllNotificationsRead(langInput: string): Promise<CommunityActionResult> {
  const viewer = await getViewer();
  if (!viewer) return fail("unauthenticated");
  const lang = await parseLang(langInput);
  if (!lang) return fail("invalid");
  try {
    await markAllNotificationsReadRows(viewer.userId);
    revalidatePath(`/${lang}/notifications`);
    return { ok: true };
  } catch (error) {
    logFailure("markAllNotificationsRead", error);
    return fail("failed");
  }
}

export async function resolveReport(
  langInput: string,
  reportIdInput: string,
  decisionInput: string,
): Promise<CommunityActionResult> {
  const viewer = await getViewer();
  if (!viewer) return fail("unauthenticated");
  if (!isAdminEmail(viewer.email)) return fail("admin_only");
  const lang = await parseLang(langInput);
  const reportId = ReportIdSchema.safeParse(reportIdInput);
  const decision = AdminReportDecisionSchema.safeParse(decisionInput);
  if (!lang || !reportId.success || !decision.success) return fail("invalid");

  try {
    if (decision.data === "dismiss") {
      const dismissed = await dismissReportRow(reportId.data, viewer.userId);
      if (!dismissed) return fail("invalid");
      revalidatePath(`/${lang}/admin/reports`);
      return { ok: true };
    }
    const submissionId = await removeReportedSubmissionRow(reportId.data, viewer.userId);
    if (submissionId === null) return fail("invalid");
    revalidateCommunity(lang, submissionId);
    revalidatePath(`/${lang}/admin/reports`);
    return { ok: true };
  } catch (error) {
    logFailure("resolveReport", error);
    return fail("failed");
  }
}
