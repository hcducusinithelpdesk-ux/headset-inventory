import { json } from "../../lib/auth.js";

const MAX_BULK = 3000;
const CHUNK = 200;

const clean = (value, max = 500) => String(value ?? "").trim().slice(0, max);

function normalize(a) {
  const created = new Date(a.createdAt);
  return {
    id: clean(a.id, 64) || crypto.randomUUID(),
    brandModel: clean(a.brandModel, 200),
    defectiveAssetId: clean(a.defectiveAssetId, 200),
    condition: clean(a.condition, 200),
    lastKnownUser: clean(a.lastKnownUser, 200),
    issueDamage: clean(a.issueDamage, 1000),
    status: clean(a.status, 100) || "Pending",
    createdAt: isNaN(created) ? new Date().toISOString() : created.toISOString(),
  };
}

const toClient = r => ({
  id: r.id,
  brandModel: r.brand_model,
  defectiveAssetId: r.defective_asset_id,
  condition: r.condition,
  lastKnownUser: r.last_known_user,
  issueDamage: r.issue_damage,
  status: r.status,
  createdAt: r.created_at,
});

export async function onRequestGet({ env }) {
  const { results } = await env.DB.prepare(
    "SELECT id, brand_model, defective_asset_id, condition, last_known_user, issue_damage, status, created_at FROM defective_headsets ORDER BY sort_order ASC, created_at DESC"
  ).all();
  return json(results.map(toClient));
}

export async function onRequestPut({ request, env, data }) {
  if (!data?.session || data.session.role !== "admin") return json({ error: "Administrator access required" }, 403);
  let body;
  try { body = await request.json(); } catch { return json({ error: "Invalid JSON body" }, 400); }
  if (!body || !clean(body.id, 64)) return json({ error: "id is required" }, 400);
  const a = normalize(body);
  const top = await env.DB.prepare("SELECT COALESCE(MIN(sort_order), 0) - 1 AS n FROM defective_headsets").first();
  await env.DB.prepare(
    `INSERT INTO defective_headsets (id, brand_model, defective_asset_id, condition, last_known_user, issue_damage, status, created_at, sort_order)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET brand_model=excluded.brand_model, defective_asset_id=excluded.defective_asset_id,
       condition=excluded.condition, last_known_user=excluded.last_known_user, issue_damage=excluded.issue_damage,
       status=excluded.status, created_at=excluded.created_at`
  ).bind(a.id, a.brandModel, a.defectiveAssetId, a.condition, a.lastKnownUser, a.issueDamage, a.status, a.createdAt, top.n).run();
  return json({ ok: true });
}

export async function onRequestPost({ request, env, data }) {
  if (!data?.session || data.session.role !== "admin") return json({ error: "Administrator access required" }, 403);
  if (!new URL(request.url).searchParams.has("bulk")) return json({ error: "Use PUT to save a record" }, 400);
  let body;
  try { body = await request.json(); } catch { return json({ error: "Invalid JSON body" }, 400); }
  const mode = body.mode === "add" ? "add" : "replace";
  if (!Array.isArray(body.items) || body.items.length === 0) return json({ error: "items must be a non-empty list" }, 400);
  if (body.items.length > MAX_BULK) return json({ error: `Too many rows (max ${MAX_BULK})` }, 413);

  const seen = new Set();
  const rows = body.items.map(normalize).map(r => {
    if (seen.has(r.id)) r.id = crypto.randomUUID();
    seen.add(r.id);
    return r;
  });

  let base = 0;
  if (mode === "add") {
    const top = await env.DB.prepare("SELECT COALESCE(MIN(sort_order), 0) AS n FROM defective_headsets").first();
    base = top.n - rows.length;
  }
  const statements = [];
  if (mode === "replace") statements.push(env.DB.prepare("DELETE FROM defective_headsets"));
  for (let i = 0; i < rows.length; i += CHUNK) {
    const part = rows.slice(i, i + CHUNK).map(r => ({
      id: r.id,
      brandModel: r.brandModel,
      defectiveAssetId: r.defectiveAssetId,
      condition: r.condition,
      lastKnownUser: r.lastKnownUser,
      issueDamage: r.issueDamage,
      status: r.status,
      createdAt: r.createdAt,
    }));
    statements.push(env.DB.prepare(
      `INSERT INTO defective_headsets (id, brand_model, defective_asset_id, condition, last_known_user, issue_damage, status, created_at, sort_order)
       SELECT json_extract(value,'$.id'), json_extract(value,'$.brandModel'), json_extract(value,'$.defectiveAssetId'),
              json_extract(value,'$.condition'), json_extract(value,'$.lastKnownUser'), json_extract(value,'$.issueDamage'),
              json_extract(value,'$.status'), json_extract(value,'$.createdAt'), ? + key
       FROM json_each(?)`
    ).bind(base + i, JSON.stringify(part)));
  }
  await env.DB.batch(statements);
  return json({ ok: true, count: rows.length }, 201);
}

export async function onRequestDelete({ request, env, data }) {
  if (!data?.session || data.session.role !== "admin") return json({ error: "Administrator access required" }, 403);
  let body;
  try { body = await request.json(); } catch { return json({ error: "Invalid JSON body" }, 400); }
  const id = clean(body && body.id, 64);
  if (!id) return json({ error: "id is required" }, 400);
  const result = await env.DB.prepare("DELETE FROM defective_headsets WHERE id = ?").bind(id).run();
  return json({ ok: true, deleted: result.meta.changes });
}
