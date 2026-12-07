import { json, getSession, makeToken, sessionCookie, safeEqual, passwordHash, fromBase64, SESSION_HOURS } from "../../lib/auth.js";

const WINDOW_MS = 10 * 60 * 1000;
const MAX_FAILS = 10;

export async function onRequestGet({ request, env }) {
  const session = await getSession(request, env);
  return session ? json(session) : json({ error: "Not signed in" }, 401);
}

export async function onRequestPost({ request, env }) {
  if (!env.ADMIN_PASSWORD) return json({ error: "Server is missing the ADMIN_PASSWORD secret" }, 500);
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) return json({ error: "Bad origin" }, 403);

  let input;
  try { input = await request.json(); } catch { return json({ error: "Invalid request" }, 400); }
  const username = String(input.username ?? "").trim();
  const password = String(input.password ?? "");
  if (!username || !password) return json({ error: "Username and password are required" }, 400);

  const ip = request.headers.get("cf-connecting-ip") || "unknown";
  const now = Date.now();
  const recent = await env.DB.prepare("SELECT COUNT(*) AS n FROM login_attempts WHERE ip = ? AND ts > ?").bind(ip, now - WINDOW_MS).first();
  if (recent && recent.n >= MAX_FAILS) return json({ error: "Too many attempts. Try again in 10 minutes." }, 429);

  let role = null, name = null;
  if (username.toLowerCase() === "administrator") {
    if (await safeEqual(password, env.ADMIN_PASSWORD)) { role = "admin"; name = "administrator"; }
  } else {
    const row = await env.DB.prepare("SELECT username, salt, password_hash FROM viewer_users WHERE username = ? COLLATE NOCASE").bind(username).first();
    if (row && await safeEqual(await passwordHash(password, fromBase64(row.salt)), row.password_hash)) { role = "viewer"; name = row.username; }
  }

  if (!role) {
    await env.DB.batch([
      env.DB.prepare("INSERT INTO login_attempts (ip, ts) VALUES (?, ?)").bind(ip, now),
      env.DB.prepare("DELETE FROM login_attempts WHERE ts < ?").bind(now - 24 * 3600 * 1000),
    ]);
    return json({ error: "Invalid username or password" }, 401);
  }

  await env.DB.prepare("DELETE FROM login_attempts WHERE ip = ?").bind(ip).run();
  const token = await makeToken(env, { u: name, role, exp: now + SESSION_HOURS * 3600 * 1000 });
  return json({ username: name, role }, 200, { "set-cookie": sessionCookie(token, SESSION_HOURS * 3600) });
}

export async function onRequestDelete() {
  return json({ ok: true }, 200, { "set-cookie": sessionCookie("", 0) });
}
