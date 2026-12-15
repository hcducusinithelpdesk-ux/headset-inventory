import {
  json,
  getSession,
  makeToken,
  sessionCookie,
  safeEqual,
  passwordHash,
  fromBase64,
  sha256Hex,
  isSameOriginMutation,
  SESSION_HOURS,
} from "../../lib/auth.js";

const WINDOW_MS = 15 * 60 * 1000;
const MAX_IP_FAILS = 10;
const MAX_USER_FAILS = 10;
const DUMMY_SALT = new Uint8Array(16);

export async function onRequestGet({ request, env }) {
  const session = await getSession(request, env);
  return session ? json(session) : json({ error: "Not signed in" }, 401);
}

export async function onRequestPost({ request, env }) {
  if (!env.ADMIN_PASSWORD) return json({ error: "Server is missing the ADMIN_PASSWORD secret" }, 500);
  const url = new URL(request.url);
  if (!isSameOriginMutation(request, url)) return json({ error: "Forbidden request origin" }, 403);
  if (!(request.headers.get("content-type") || "").toLowerCase().includes("application/json")) {
    return json({ error: "JSON body required" }, 415);
  }

  let input;
  try { input = await request.json(); } catch { return json({ error: "Invalid request" }, 400); }
  const username = String(input?.username ?? "").trim();
  const password = String(input?.password ?? "");
  if (!username || !password) return json({ error: "Username and password are required" }, 400);
  if (username.length > 64 || password.length > 256) return json({ error: "Invalid username or password" }, 400);

  const ip = request.headers.get("cf-connecting-ip") || "unknown";
  const userKey = `user:${username.toLowerCase()}`;
  const now = Date.now();
  const cutoff = now - WINDOW_MS;

  const [ipFails, userFails] = await Promise.all([
    env.DB.prepare("SELECT COUNT(*) AS n FROM login_attempts WHERE ip = ? AND ts > ?").bind(ip, cutoff).first(),
    env.DB.prepare("SELECT COUNT(*) AS n FROM login_attempts WHERE ip = ? AND ts > ?").bind(userKey, cutoff).first(),
  ]);
  if ((ipFails && ipFails.n >= MAX_IP_FAILS) || (userFails && userFails.n >= MAX_USER_FAILS)) {
    return json({ error: "Too many failed attempts. Try again in 15 minutes." }, 429);
  }

  let role = null, name = null, fp = null;
  if (username.toLowerCase() === "administrator") {
    if (await safeEqual(password, env.ADMIN_PASSWORD)) {
      role = "admin";
      name = "administrator";
    }
  } else {
    const row = await env.DB.prepare("SELECT username, salt, password_hash, role FROM viewer_users WHERE username = ? COLLATE NOCASE").bind(username).first();
    if (row) {
      const candidateHash = await passwordHash(password, fromBase64(row.salt));
      if (await safeEqual(candidateHash, row.password_hash)) {
        role = row.role === "admin" ? "admin" : "viewer";
        name = row.username;
        fp = (await sha256Hex(`${row.password_hash}:${role}`)).slice(0, 16);
      }
    } else {
      // Constant-work dummy hash to prevent username enumeration via timing.
      await passwordHash(password, DUMMY_SALT);
    }
  }

  if (!role) {
    await env.DB.batch([
      env.DB.prepare("INSERT INTO login_attempts (ip, ts) VALUES (?, ?)").bind(ip, now),
      env.DB.prepare("INSERT INTO login_attempts (ip, ts) VALUES (?, ?)").bind(userKey, now),
      env.DB.prepare("DELETE FROM login_attempts WHERE ts < ?").bind(now - 24 * 3600 * 1000),
    ]);
    return json({ error: "Invalid username or password" }, 401);
  }

  await env.DB.batch([
    env.DB.prepare("DELETE FROM login_attempts WHERE ip = ?").bind(ip),
    env.DB.prepare("DELETE FROM login_attempts WHERE ip = ?").bind(userKey),
  ]);
  const payload = { u: name, role, exp: now + SESSION_HOURS * 3600 * 1000, ...(fp ? { fp } : {}) };
  const token = await makeToken(env, payload);
  return json({ username: name, role }, 200, { "set-cookie": sessionCookie(token, SESSION_HOURS * 3600) });
}

export async function onRequestDelete({ request }) {
  const url = new URL(request.url);
  if (!isSameOriginMutation(request, url)) return json({ error: "Forbidden request origin" }, 403);
  return json({ ok: true }, 200, { "set-cookie": sessionCookie("", 0) });
}
