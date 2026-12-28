import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { nextCookies } from "better-auth/next-js";
import { db } from "@/lib/db/client";
import {
  authAccounts,
  authSessions,
  authUsers,
  authVerifications,
} from "@/lib/db/auth-schema";
import { getAuthEnv, type AuthEnv } from "./env";

type AuthInstance = ReturnType<typeof createAuth>;
type AuthCache = { env: AuthEnv; instance: AuthInstance };

const globalForAuth = globalThis as unknown as { khazinAuth?: AuthCache };

function sameEnv(a: AuthEnv, b: AuthEnv): boolean {
  return (
    a.secret === b.secret &&
    a.baseUrl === b.baseUrl &&
    a.google?.clientId === b.google?.clientId &&
    a.google?.clientSecret === b.google?.clientSecret
  );
}

function createAuth(env: AuthEnv) {
  return betterAuth({
    secret: env.secret,
    baseURL: env.baseUrl,
    database: drizzleAdapter(db, {
      provider: "pg",
      schema: {
        user: authUsers,
        session: authSessions,
        account: authAccounts,
        verification: authVerifications,
      },
    }),
    emailAndPassword: { enabled: false },
    socialProviders: env.google
      ? {
          google: {
            clientId: env.google.clientId,
            clientSecret: env.google.clientSecret,
            prompt: "select_account",
          },
        }
      : undefined,
    user: {
      additionalFields: {
        bio: { type: "string", required: false, input: false },
      },
    },
    plugins: [nextCookies()],
  });
}

/** Lazily creates the Better Auth instance; null when configuration is incomplete. */
export function getAuth(): AuthInstance | null {
  const env = getAuthEnv();
  if (!env) {
    globalForAuth.khazinAuth = undefined;
    return null;
  }
  let cached = globalForAuth.khazinAuth;
  if (!cached?.env || !cached?.instance || !sameEnv(cached.env, env)) {
    cached = { env, instance: createAuth(env) };
    globalForAuth.khazinAuth = cached;
  }
  return cached.instance;
}
