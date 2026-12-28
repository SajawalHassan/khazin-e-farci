import { describe, expect, it } from "vitest";
import {
  consumeTranslationRateLimit,
  readTranslationQuota,
  type RateLimitStore,
} from "@/lib/translations/rate-limit";

function makeStore(clock: { now: number }) {
  const rows = new Map<string, { count: number; windowStart: Date }>();
  const store: RateLimitStore = {
    async consumeRateLimit(bucketType, bucketKey, _windowMs, limit) {
      const storeKey = `${bucketType}:${bucketKey}`;
      const existing = rows.get(storeKey);
      const next = existing
        ? { count: existing.count + 1, windowStart: existing.windowStart }
        : { count: 1, windowStart: new Date(clock.now) };
      rows.set(storeKey, next);
      return next.count <= limit;
    },
    async getRateLimitState(bucketType, bucketKey) {
      const row = rows.get(`${bucketType}:${bucketKey}`);
      return row ? { count: row.count, windowStart: row.windowStart } : null;
    },
  };
  return { store, rows };
}

describe("translation rate limits", () => {
  it("limits anonymous visitors per IP to 1 per minute and 5 per UTC day", async () => {
    const clock = { now: Date.parse("2026-12-23T10:00:05.000Z") };
    const { store } = makeStore(clock);
    const opts = { ip: "1.2.3.4", now: () => clock.now };

    const first = await consumeTranslationRateLimit(store, opts);
    expect(first.allowed).toBe(true);
    expect(first.quota).toMatchObject({
      authenticated: false,
      dailyLimit: 5,
      dailyUsed: 1,
      dailyRemaining: 4,
      minuteLimit: 1,
      minuteRemaining: 0,
      signedInMinuteLimit: 2,
      signedInDailyLimit: 15,
      resetsAt: "2026-12-24T00:00:00.000Z",
    });

    const minuteBlocked = await consumeTranslationRateLimit(store, opts);
    expect(minuteBlocked.allowed).toBe(false);
    expect(minuteBlocked.limitWindow).toBe("minute");
    expect(minuteBlocked.retryAfterSeconds).toBe(55);
    expect(minuteBlocked.quota.dailyRemaining).toBe(4);

    for (let minute = 1; minute <= 4; minute++) {
      clock.now = Date.parse("2026-12-23T10:00:05.000Z") + minute * 60_000;
      const allowed = await consumeTranslationRateLimit(store, opts);
      expect(allowed.allowed).toBe(true);
    }
    expect((await readTranslationQuota(store, opts)).dailyRemaining).toBe(0);

    clock.now = Date.parse("2026-12-23T10:05:05.000Z");
    const dayBlocked = await consumeTranslationRateLimit(store, opts);
    expect(dayBlocked.allowed).toBe(false);
    expect(dayBlocked.limitWindow).toBe("day");
    expect(dayBlocked.quota.dailyRemaining).toBe(0);
  });

  it("keeps anonymous quotas independent per IP", async () => {
    const clock = { now: Date.parse("2026-12-23T10:00:05.000Z") };
    const { store } = makeStore(clock);
    const now = () => clock.now;

    expect((await consumeTranslationRateLimit(store, { ip: "1.1.1.1", now })).allowed).toBe(true);
    expect((await consumeTranslationRateLimit(store, { ip: "1.1.1.1", now })).allowed).toBe(false);
    expect((await consumeTranslationRateLimit(store, { ip: "2.2.2.2", now })).allowed).toBe(true);
  });

  it("limits signed-in users per user ID to 2 per minute and 15 per day", async () => {
    const clock = { now: Date.parse("2026-12-23T10:00:05.000Z") };
    const { store } = makeStore(clock);
    const opts = { ip: "1.2.3.4", userId: "user-1", now: () => clock.now };

    const first = await consumeTranslationRateLimit(store, opts);
    expect(first.allowed).toBe(true);
    expect(first.quota).toMatchObject({
      authenticated: true,
      dailyLimit: 15,
      dailyUsed: 1,
      dailyRemaining: 14,
      minuteLimit: 2,
      minuteRemaining: 1,
    });
    expect((await consumeTranslationRateLimit(store, opts)).allowed).toBe(true);
    const blocked = await consumeTranslationRateLimit(store, opts);
    expect(blocked.allowed).toBe(false);
    expect(blocked.limitWindow).toBe("minute");

    clock.now += 60_000;
    for (let i = 0; i < 12; i++) {
      const res = await consumeTranslationRateLimit(store, {
        ...opts,
        now: () => (clock.now += i % 2 === 0 ? 0 : 60_000),
      });
      expect(res.allowed).toBe(true);
    }
    expect((await readTranslationQuota(store, opts)).dailyRemaining).toBe(1);
  });

  it("uses user ID rather than IP for signed-in quotas and resets daily usage at UTC midnight", async () => {
    const clock = { now: Date.parse("2026-12-23T23:59:00.000Z") };
    const { store } = makeStore(clock);
    const now = () => clock.now;

    expect((await consumeTranslationRateLimit(store, { ip: "1.1.1.1", userId: "user-2", now })).allowed).toBe(true);
    expect(
      (await consumeTranslationRateLimit(store, { ip: "1.1.1.1", userId: "user-2", now })).quota.dailyRemaining,
    ).toBe(13);

    clock.now = Date.parse("2026-12-24T00:00:01.000Z");
    const afterMidnight = await consumeTranslationRateLimit(store, {
      ip: "9.9.9.9",
      userId: "user-2",
      now,
    });
    expect(afterMidnight.allowed).toBe(true);
    expect(afterMidnight.quota).toMatchObject({
      authenticated: true,
      dailyUsed: 1,
      dailyRemaining: 14,
      resetsAt: "2026-12-25T00:00:00.000Z",
    });
  });

  it("reports an initial quota snapshot without consuming", async () => {
    const clock = { now: Date.parse("2026-12-23T10:00:05.000Z") };
    const { store, rows } = makeStore(clock);
    const quota = await readTranslationQuota(store, { ip: "1.2.3.4", now: () => clock.now });
    expect(quota).toEqual({
      authenticated: false,
      dailyLimit: 5,
      dailyUsed: 0,
      dailyRemaining: 5,
      minuteLimit: 1,
      minuteRemaining: 1,
      signedInMinuteLimit: 2,
      signedInDailyLimit: 15,
      resetsAt: "2026-12-24T00:00:00.000Z",
    });
    expect(rows.size).toBe(0);
  });
});
