import type {
  CommunityStore,
  CreateCustomSubmissionInput,
  CustomPhotoDraftRow,
} from "@/lib/community/store";
import type { RateLimitBucketType, RateLimitState } from "@/lib/translations/rate-limit";
import type { CustomVocabularyBody } from "@/lib/vocab/schema";

type BucketRow = { count: number; windowStart: Date };

type FakeSubmission = CreateCustomSubmissionInput & {
  id: string;
  vocabularyBody?: CustomVocabularyBody | null;
};

export type FakeCommunityStore = CommunityStore & {
  clock: { now: number };
  submissions: FakeSubmission[];
  drafts: Map<string, CustomPhotoDraftRow>;
  rows: Map<string, BucketRow>;
  bucketCount(bucketType: RateLimitBucketType, bucketKey: string): number;
};

export function makeFakeCommunityStore(
  initialNow = Date.parse("2026-12-23T10:00:05.000Z"),
): FakeCommunityStore {
  const clock = { now: initialNow };
  const rows = new Map<string, BucketRow>();
  const submissions: FakeSubmission[] = [];
  const drafts = new Map<string, CustomPhotoDraftRow>();
  let nextSubmissionId = 1;

  function nextUuid(): string {
    const value = nextSubmissionId++;
    return `00000000-0000-4000-8000-${String(value).padStart(12, "0")}`;
  }

  function bucketKey(type: RateLimitBucketType, key: string) {
    return `${type}:${key}`;
  }

  function isActive(row: BucketRow, windowMs: number) {
    return clock.now - row.windowStart.getTime() < windowMs;
  }

  function stateFor(type: RateLimitBucketType, key: string): RateLimitState | null {
    const row = rows.get(bucketKey(type, key));
    return row ? { count: row.count, windowStart: row.windowStart } : null;
  }

  function consumeWithCost(
    type: RateLimitBucketType,
    key: string,
    windowMs: number,
    limit: number,
    cost: number,
  ): boolean {
    const mapKey = bucketKey(type, key);
    const existing = rows.get(mapKey);
    const active = existing ? isActive(existing, windowMs) : false;
    const nextCount = active ? existing!.count + cost : cost;
    if (nextCount > limit) return false;
    rows.set(mapKey, {
      count: nextCount,
      windowStart: active ? existing!.windowStart : new Date(clock.now),
    });
    return true;
  }

  const store: FakeCommunityStore = {
    clock,
    submissions,
    drafts,
    rows,
    bucketCount(type, key) {
      return rows.get(bucketKey(type, key))?.count ?? 0;
    },

    async consumeRateLimit(type, key, windowMs, limit) {
      return consumeWithCost(type, key, windowMs, limit, 1);
    },

    async getRateLimitState(type, key) {
      return stateFor(type, key);
    },

    async consumeRateLimitCost(type, key, windowMs, limit, cost) {
      if (cost <= 0) return true;
      if (cost > limit) return false;
      return consumeWithCost(type, key, windowMs, limit, cost);
    },

    async refundRateLimit(type, key, windowMs, cost) {
      if (cost <= 0) return;
      const mapKey = bucketKey(type, key);
      const existing = rows.get(mapKey);
      if (!existing || !isActive(existing, windowMs)) return;
      rows.set(mapKey, {
        count: Math.max(0, existing.count - cost),
        windowStart: existing.windowStart,
      });
    },

    async createSubmission(input) {
      const id = nextUuid();
      submissions.push({ ...input, id, vocabularyBody: null });
      return id;
    },

    async updateSubmissionVocabulary(submissionId, vocabularyBody) {
      const submission = submissions.find((entry) => entry.id === submissionId);
      if (submission) submission.vocabularyBody = vocabularyBody;
    },

    async createPhotoDraft(input) {
      drafts.set(input.id, {
        id: input.id,
        userId: input.userId,
        translationPaid: true,
        status: "draft",
        leaseExpiresAt: null,
      });
    },

    async getPhotoDraft(id, userId) {
      const draft = drafts.get(id);
      if (!draft || draft.userId !== userId) return null;
      return { ...draft };
    },

    async claimPhotoDraft(id, userId, leaseMs) {
      const draft = drafts.get(id);
      if (!draft || draft.userId !== userId || !draft.translationPaid) return false;
      const activeLease =
        draft.status === "pending" &&
        draft.leaseExpiresAt !== null &&
        draft.leaseExpiresAt.getTime() > clock.now;
      if (draft.status !== "draft" && !activeLease && draft.status !== "pending") return false;
      if (activeLease) return false;
      drafts.set(id, {
        ...draft,
        status: "pending",
        leaseExpiresAt: new Date(clock.now + leaseMs),
      });
      return true;
    },

    async releasePhotoDraft(id, userId) {
      const draft = drafts.get(id);
      if (!draft || draft.userId !== userId || draft.status !== "pending") return;
      drafts.set(id, { ...draft, status: "draft", leaseExpiresAt: null });
    },

    async deletePhotoDraft(id, userId) {
      const draft = drafts.get(id);
      if (draft && draft.userId === userId) drafts.delete(id);
    },
  };

  return store;
}
