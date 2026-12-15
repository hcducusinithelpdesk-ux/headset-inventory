import { json, passwordHash, toBase64 } from "../../lib/auth.js";

const VALID_ROLES = new Set(["viewer", "admin"]);

// The middleware already enforces authentication, same-origin checks, and admin role for mutations.
export async function onRequestGet({ env, data }) {
  if (!data?.session || data.session.role !== "admin") return json({ error: "Administrator access required" }, 403);
  const { results } = await env.DB.prepare("SELECT username, role, created_at FROM viewer_users ORDER BY username COLLATE NOCASE").all();
  return json(results);
}

export async function onRequestPost({ request, env, data }) {
  if (!data?.session || data.session.role !== "admin") return json({ error: "Administrator access required" }, 403);
  let input;
  try { input = await request.json(); } catch { return json({ error: "Invalid request" }, 400); }
  const username = String(input?.username ?? "").trim();
  const password = String(input?.password ?? "");
  const role = input?.role === undefined ? "viewer" : String(input.role).trim().toLowerCase();
  if (!VALID_ROLES.has(role)) return json({ error: "Role must be viewer or admin" }, 400);
  if (!/^[a-zA-Z0-9._-]{3,40}$/.test(username)) {
    return json({ error: "Username must be 3-40 characters: letters, numbers, dot, underscore or dash" }, 400);
  }
  if (username.toLowerCase() === "administrator") return json({ error: "That username is reserved" }, 409);
  if (password.length < 8 || password.length > 128) {
    return json({ error: "Password must be 8-128 characters" }, 400);
  }
  if (!/[a-zA-Z]/.test(password) || !/[0-9]/.test(password)) {
    return json({ error: "Password must include at least one letter and one number" }, 400);
  }
  if (password.toLowerCase().includes(username.toLowerCase())) {
    return json({ error: "Password cannot contain the username" }, 400);
  }

  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await passwordHash(password, salt);
  try {
    await env.DB.prepare("INSERT INTO viewer_users (username, salt, password_hash, role) VALUES (?, ?, ?, ?)").bind(username, toBase64(salt), hash, role).run();
    return json({ ok: true }, 201);
  } catch {
    return json({ error: "Username already exists" }, 409);
  }
}

export async function onRequestDelete({ request, env, data }) {
  if (!data?.session || data.session.role !== "admin") return json({ error: "Administrator access required" }, 403);
  let input;
  try { input = await request.json(); } catch { return json({ error: "Invalid request" }, 400); }
  const username = String(input?.username ?? "").trim();
  if (!username) return json({ error: "Username is required" }, 400);
  if (username.toLowerCase() === "administrator" || username.toLowerCase() === data.session.username.toLowerCase()) {
    return json({ error: "Cannot remove this active administrator account" }, 400);
  }
  const result = await env.DB.prepare("DELETE FROM viewer_users WHERE username = ? COLLATE NOCASE").bind(username).run();
  return json({ ok: true, deleted: result.meta.changes });
}
