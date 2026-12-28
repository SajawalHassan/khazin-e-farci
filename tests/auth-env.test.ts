import { afterEach, describe, expect, it, vi } from "vitest";
import { getAuthEnv, isGoogleSignInConfigured } from "@/lib/auth/env";

const SECRET = "s".repeat(32);

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("auth environment status", () => {
  it("requires a strong secret and valid http base URL", () => {
    vi.stubEnv("BETTER_AUTH_SECRET", "short");
    vi.stubEnv("BETTER_AUTH_URL", "http://localhost:3000");
    expect(getAuthEnv()).toBeNull();

    vi.stubEnv("BETTER_AUTH_SECRET", SECRET);
    vi.stubEnv("BETTER_AUTH_URL", "javascript:alert(1)");
    expect(getAuthEnv()).toBeNull();

    vi.stubEnv("BETTER_AUTH_URL", "http://localhost:3000/");
    expect(getAuthEnv()).toMatchObject({
      secret: SECRET,
      baseUrl: "http://localhost:3000",
      google: null,
    });
  });

  it("enables Google sign-in only when both credentials are present", () => {
    vi.stubEnv("BETTER_AUTH_SECRET", SECRET);
    vi.stubEnv("BETTER_AUTH_URL", "https://example.org");
    vi.stubEnv("GOOGLE_CLIENT_ID", "client-id");
    vi.stubEnv("GOOGLE_CLIENT_SECRET", "");
    expect(isGoogleSignInConfigured()).toBe(false);

    vi.stubEnv("GOOGLE_CLIENT_SECRET", "client-secret");
    expect(isGoogleSignInConfigured()).toBe(true);
    expect(getAuthEnv()?.google).toEqual({
      clientId: "client-id",
      clientSecret: "client-secret",
    });
  });
});
