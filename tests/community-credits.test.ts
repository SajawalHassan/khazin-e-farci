import { describe, expect, it } from "vitest";
import { makeFakeCommunityStore } from "./helpers/community-store";
import {
  consumeCustomSubmissionAttempt,
  consumeCustomSubmissionCredits,
  refundCustomSubmissionCredits,
} from "@/lib/translations/rate-limit";

const START = Date.parse("2026-12-23T10:00:05.000Z");
const MINUTE_KEY = String(Math.floor(START / 60_000));

describe("custom submission credits", () => {
  it("charges one minute attempt and one daily/global credit for text", async () => {
    const store = makeFakeCommunityStore(START);
    const opts = { userId: "user-1", now: () => store.clock.now };

    const result = await consumeCustomSubmissionCredits(store, opts, 1);
    expect(result.allowed).toBe(true);
    expect(result.quota).toMatchObject({
      dailyLimit: 15,
      dailyUsed: 1,
      dailyRemaining: 14,
      minuteLimit: 2,
      minuteRemaining: 1,
    });
    expect(store.bucketCount("global_day", "translation_global:2026-12-23")).toBe(1);
  });

  it("charges three daily/global credits for a photo and rejects over-limit without recording", async () => {
    const store = makeFakeCommunityStore(START);
    const opts = { userId: "user-1", now: () => store.clock.now };

    const result = await consumeCustomSubmissionCredits(store, opts, 3);
    expect(result.allowed).toBe(true);
    expect(result.quota).toMatchObject({ dailyUsed: 3, dailyRemaining: 12, minuteRemaining: 1 });
    expect(store.bucketCount("global_day", "translation_global:2026-12-23")).toBe(3);

    for (let i = 0; i < 4; i++) {
      store.clock.now += 60_000;
      const allowed = await consumeCustomSubmissionCredits(store, opts, 3);
      expect(allowed.allowed).toBe(true);
    }
    expect(store.bucketCount("user_day", "user-1:2026-12-23")).toBe(15);
    expect(store.bucketCount("global_day", "translation_global:2026-12-23")).toBe(15);

    store.clock.now += 60_000;
    const denied = await consumeCustomSubmissionCredits(store, opts, 3);
    expect(denied.allowed).toBe(false);
    expect(denied.error).toBe("insufficient_credits");
    expect(denied.limitWindow).toBe("day");
    expect(denied.quota.dailyRemaining).toBe(0);
    expect(store.bucketCount("user_day", "user-1:2026-12-23")).toBe(15);
    expect(store.bucketCount("global_day", "translation_global:2026-12-23")).toBe(15);
  });

  it("refunds the daily charge when the global daily limit denies the charge", async () => {
    const store = makeFakeCommunityStore(START);
    const opts = { userId: "user-1", now: () => store.clock.now };
    store.rows.set("global_day:translation_global:2026-12-23", {
      count: 299,
      windowStart: new Date(START),
    });
    store.rows.set("user_day:user-1:2026-12-23", {
      count: 4,
      windowStart: new Date(START),
    });

    const denied = await consumeCustomSubmissionCredits(store, opts, 3);
    expect(denied.allowed).toBe(false);
    expect(denied.error).toBe("rate_limit_exceeded");
    expect(store.bucketCount("user_day", "user-1:2026-12-23")).toBe(4);
    expect(store.bucketCount("global_day", "translation_global:2026-12-23")).toBe(299);
    // Minute attempt is still consumed even when credits are denied.
    expect(store.bucketCount("user", `user-1:${MINUTE_KEY}`)).toBe(1);
  });

  it("consumes only the minute gate to confirm a paid photo draft", async () => {
    const store = makeFakeCommunityStore(START);
    const opts = { userId: "user-1", now: () => store.clock.now };
    store.rows.set("user_day:user-1:2026-12-23", { count: 3, windowStart: new Date(START) });
    store.rows.set("global_day:translation_global:2026-12-23", {
      count: 3,
      windowStart: new Date(START),
    });

    const result = await consumeCustomSubmissionAttempt(store, opts);
    expect(result.allowed).toBe(true);
    expect(result.quota).toMatchObject({ dailyUsed: 3, dailyRemaining: 12, minuteRemaining: 1 });
    expect(store.bucketCount("user_day", "user-1:2026-12-23")).toBe(3);
    expect(store.bucketCount("global_day", "translation_global:2026-12-23")).toBe(3);

    const second = await consumeCustomSubmissionAttempt(store, opts);
    expect(second.allowed).toBe(true);
    expect(second.quota.minuteRemaining).toBe(0);

    const minuteDenied = await consumeCustomSubmissionAttempt(store, opts);
    expect(minuteDenied.allowed).toBe(false);
    expect(minuteDenied.limitWindow).toBe("minute");
    expect(minuteDenied.retryAfterSeconds).toBe(55);
  });

  it("refunds daily and global credits without restoring the minute attempt", async () => {
    const store = makeFakeCommunityStore(START);
    const opts = { userId: "user-1", now: () => store.clock.now };

    const consumed = await consumeCustomSubmissionCredits(store, opts, 3);
    expect(consumed.allowed).toBe(true);
    const quota = await refundCustomSubmissionCredits(store, opts, 3);
    expect(quota).toMatchObject({ dailyUsed: 0, dailyRemaining: 15, minuteRemaining: 1 });
    expect(store.bucketCount("global_day", "translation_global:2026-12-23")).toBe(0);
    expect(store.bucketCount("user", `user-1:${MINUTE_KEY}`)).toBe(1);
  });

  it("does not refund buckets whose window has expired", async () => {
    const store = makeFakeCommunityStore(START);
    const opts = { userId: "user-1", now: () => store.clock.now };
    const expired = new Date(START - 25 * 60 * 60 * 1000);
    store.rows.set("user_day:user-1:2026-12-23", { count: 3, windowStart: expired });
    store.rows.set("global_day:translation_global:2026-12-23", {
      count: 3,
      windowStart: expired,
    });
    await refundCustomSubmissionCredits(store, opts, 3);
    expect(store.bucketCount("user_day", "user-1:2026-12-23")).toBe(3);
    expect(store.bucketCount("global_day", "translation_global:2026-12-23")).toBe(3);
  });
});
