import { json, getSession } from "../../lib/auth.js";

// Every /api route except /api/login needs a signed session cookie.
// Anything that changes data needs the administrator role.
export async function onRequest(context) {
  const { request, env, next } = context;
  const url = new URL(request.url);
  if (url.pathname === "/api/login") return next();

  const session = await getSession(request, env);
  if (!session) return json({ error: "Sign in required" }, 401);
  context.data.session = session;

  if (request.method !== "GET" && request.method !== "HEAD") {
    if (session.role !== "admin") return json({ error: "Administrator access required" }, 403);
    const origin = request.headers.get("origin");
    if (origin && origin !== url.origin) return json({ error: "Bad origin" }, 403);
    if (!(request.headers.get("content-type") || "").includes("application/json")) return json({ error: "JSON body required" }, 415);
  }
  return next();
}
