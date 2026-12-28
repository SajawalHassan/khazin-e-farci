import { getAuth } from "@/lib/auth/server";
import { toNextJsHandler } from "better-auth/next-js";

function handle(request: Request) {
  const auth = getAuth();
  if (!auth) {
    return Promise.resolve(
      Response.json(
        { error: "auth_not_configured", message: "Authentication is not configured." },
        { status: 503 },
      ),
    );
  }
  return auth.handler(request);
}

export const { GET, POST } = toNextJsHandler(handle);
