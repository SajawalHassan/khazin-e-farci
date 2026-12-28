import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { connection } from "next/server";
import { getAuth } from "./server";

export type Viewer = {
  userId: string;
  name: string;
  email: string;
  image: string | null;
  bio: string | null;
  createdAt: Date;
};

/**
 * Request-scoped session read. Returns null for anonymous visitors or when
 * auth is not configured, keeping every public page usable either way.
 */
export const getViewer = cache(async (): Promise<Viewer | null> => {
  const auth = getAuth();
  if (!auth) return null;
  await connection();
  try {
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session?.user) return null;
    const user = session.user as typeof session.user & { bio?: string | null };
    return {
      userId: session.user.id,
      name: session.user.name,
      email: session.user.email,
      image: session.user.image ?? null,
      bio: user.bio ?? null,
      createdAt: session.user.createdAt,
    };
  } catch (error) {
    console.error("Failed to read the current auth session", error);
    return null;
  }
});
