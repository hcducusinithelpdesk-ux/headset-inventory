import { json, getSession, isSameOriginMutation } from "../../lib/auth.js";

const ALLOWED_METHODS = new Set(["GET", "HEAD", "POST", "PUT", "DELETE"]);

// Every /api route except /api/login needs a signed session cookie.
// Anything that changes data needs the administrator role and same-origin fetch headers.
export async function onRequest(context) {
  const { request, env, next } = context;
  if (!ALLOWED_METHODS.has(request.method)) return json({ error: "Method not allowed" }, 405);

  const url = new URL(request.url);
  if (url.pathname === "/api/login") return next();

  const session = await getSession(request, env);
  if (!session) return json({ error: "Sign in required" }, 401);
  context.data.session = session;

  if (request.method !== "GET" && request.method !== "HEAD") {
    if (session.role !== "admin") return json({ error: "Administrator access required" }, 403);
    if (!isSameOriginMutation(request, url)) return json({ error: "Forbidden request origin" }, 403);
    if (!(request.headers.get("content-type") || "").toLowerCase().includes("application/json")) {
      return json({ error: "JSON body required" }, 415);
    }
  }
  return next();
}
