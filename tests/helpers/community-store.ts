import type {
  CommunityStore,
  CreateCustomSubmissionInput,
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
  rows: Map<string, BucketRow>;
  bucketCount(bucketType: RateLimitBucketType, bucketKey: string): number;
};

export function makeFakeCommunityStore(
  initialNow = Date.parse("2026-12-23T10:00:05.000Z"),
): FakeCommunityStore {
  const clock = { now: initialNow };
  const rows = new Map<string, BucketRow>();
  const submissions: FakeSubmission[] = [];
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
  };

  return store;
}
