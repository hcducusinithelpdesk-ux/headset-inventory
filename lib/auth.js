const enc = new TextEncoder();
const dec = new TextDecoder();

export const SESSION_HOURS = 8;
export const COOKIE = "__Host-hi_session";

const SECURITY_HEADERS = {
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
  "referrer-policy": "no-referrer",
  "cache-control": "no-store",
  "pragma": "no-cache",
};

export const json = (value, status = 200, headers = {}) => new Response(JSON.stringify(value), {
  status,
  headers: { "content-type": "application/json; charset=utf-8", ...SECURITY_HEADERS, ...headers },
});

const b64u = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromB64u = text => Uint8Array.from(atob(text.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));

export async function sha256Hex(value) {
  const digest = await crypto.subtle.digest("SHA-256", enc.encode(String(value ?? "")));
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("");
}

export async function safeEqual(a, b) {
  const [x, y] = await Promise.all([
    crypto.subtle.digest("SHA-256", enc.encode(String(a))),
    crypto.subtle.digest("SHA-256", enc.encode(String(b))),
  ]);
  const ax = new Uint8Array(x), ay = new Uint8Array(y);
  let diff = 0;
  for (let i = 0; i < ax.length; i++) diff |= ax[i] ^ ay[i];
  return diff === 0;
}

async function hmacKey(env) {
  const adminDigest = await sha256Hex(env.ADMIN_PASSWORD);
  const secret = env.SESSION_SECRET
    ? `v2:${env.SESSION_SECRET}:${adminDigest}`
    : `v2:session:${adminDigest}`;
  return crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

export async function makeToken(env, payload) {
  const body = b64u(enc.encode(JSON.stringify(payload)));
  const sig = await crypto.subtle.sign("HMAC", await hmacKey(env), enc.encode(body));
  return body + "." + b64u(sig);
}

async function readToken(env, token) {
  try {
    const [body, sig] = String(token).split(".");
    if (!body || !sig) return null;
    const ok = await crypto.subtle.verify("HMAC", await hmacKey(env), fromB64u(sig), enc.encode(body));
    if (!ok) return null;
    const payload = JSON.parse(dec.decode(fromB64u(body)));
    return payload && typeof payload.exp === "number" && payload.exp > Date.now() ? payload : null;
  } catch { return null; }
}

export function sessionCookie(token, maxAgeSeconds) {
  return `${COOKIE}=${token}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${maxAgeSeconds}`;
}

export function isSameOriginMutation(request, url) {
  const origin = request.headers.get("origin");
  if (origin && origin !== url.origin) return false;
  const secFetch = request.headers.get("sec-fetch-site");
  if (secFetch && secFetch !== "same-origin" && secFetch !== "none") return false;
  if (!origin && secFetch !== "same-origin") return false;
  return request.headers.get("x-requested-with") === "fetch";
}

export async function getSession(request, env) {
  if (!env.ADMIN_PASSWORD) return null;
  const match = (request.headers.get("cookie") || "").match(/(?:^|;\s*)__Host-hi_session=([^;]+)/);
  if (!match) return null;
  const payload = await readToken(env, match[1]);
  if (!payload || !payload.u || (payload.role !== "admin" && payload.role !== "viewer")) return null;
  if (payload.u.toLowerCase() !== "administrator") {
    const row = await env.DB.prepare("SELECT password_hash, role FROM viewer_users WHERE username = ? COLLATE NOCASE").bind(payload.u).first();
    if (!row || !payload.fp || row.role !== payload.role) return null;
    const expectedFp = (await sha256Hex(`${row.password_hash}:${row.role}`)).slice(0, 16);
    if (!(await safeEqual(payload.fp, expectedFp))) return null;
  } else if (payload.role !== "admin") {
    return null;
  }
  return { username: payload.u, role: payload.role };
}

// Same PBKDF2 settings as the existing viewer_users rows (Workers cap iterations at 100000).
export async function passwordHash(password, saltBytes) {
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt: saltBytes, iterations: 100000, hash: "SHA-256" }, key, 256);
  return btoa(String.fromCharCode(...new Uint8Array(bits)));
}
export const toBase64 = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes)));
export const fromBase64 = value => Uint8Array.from(atob(value), c => c.charCodeAt(0));
