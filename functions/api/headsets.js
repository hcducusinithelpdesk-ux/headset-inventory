import { json } from "../../lib/auth.js";

const STATUSES = ["Available", "Issued", "Defective", "Surrender"];
const MAX_BULK = 3000;
const CHUNK = 200;

const clean = (value, max = 500) => String(value ?? "").trim().slice(0, max);

function normalize(a) {
  const created = new Date(a.createdAt);
  return {
    id: clean(a.id, 64) || crypto.randomUUID(),
    tag: clean(a.tag, 100),
    brand: clean(a.brand, 200),
    model: clean(a.model, 200),
    serial: clean(a.serial, 200),
    status: STATUSES.includes(a.status) ? a.status : "Available",
    assignedTo: clean(a.assignedTo, 200),
    department: clean(a.department, 200),
    notes: clean(a.notes, 1000),
    createdAt: isNaN(created) ? new Date().toISOString() : created.toISOString(),
  };
}

const toClient = r => ({
  id: r.id, tag: r.asset_tag, brand: r.brand, model: r.model, serial: r.serial_number, status: r.status,
  assignedTo: r.assigned_to, department: r.department, notes: r.notes, createdAt: r.created_at,
});

export async function onRequestGet({ env }) {
  const { results } = await env.DB.prepare(
    "SELECT id, asset_tag, brand, model, serial_number, status, assigned_to, department, notes, created_at FROM headsets ORDER BY sort_order ASC, created_at DESC"
  ).all();
  return json(results.map(toClient));
}

// Create or update one record.
export async function onRequestPut({ request, env, data }) {
  if (!data?.session || data.session.role !== "admin") return json({ error: "Administrator access required" }, 403);
  let body;
  try { body = await request.json(); } catch { return json({ error: "Invalid JSON body" }, 400); }
  if (!body || !clean(body.id, 64)) return json({ error: "id is required" }, 400);
  const a = normalize(body);
  const top = await env.DB.prepare("SELECT COALESCE(MIN(sort_order), 0) - 1 AS n FROM headsets").first();
  await env.DB.prepare(
    `INSERT INTO headsets (id, asset_tag, brand, model, serial_number, status, assigned_to, department, notes, created_at, sort_order)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET asset_tag=excluded.asset_tag, brand=excluded.brand, model=excluded.model,
       serial_number=excluded.serial_number, status=excluded.status, assigned_to=excluded.assigned_to,
       department=excluded.department, notes=excluded.notes, created_at=excluded.created_at`
  ).bind(a.id, a.tag, a.brand, a.model, a.serial, a.status, a.assignedTo, a.department, a.notes, a.createdAt, top.n).run();
  return json({ ok: true });
}

// POST /api/headsets?bulk=1  { mode: "replace" | "add", items: [...] }  (Excel import)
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
    const top = await env.DB.prepare("SELECT COALESCE(MIN(sort_order), 0) AS n FROM headsets").first();
    base = top.n - rows.length;
  }
  const statements = [];
  if (mode === "replace") statements.push(env.DB.prepare("DELETE FROM headsets"));
  for (let i = 0; i < rows.length; i += CHUNK) {
    const part = rows.slice(i, i + CHUNK).map(r => ({
      id: r.id, tag: r.tag, brand: r.brand, model: r.model, serial: r.serial, status: r.status,
      assignedTo: r.assignedTo, department: r.department, notes: r.notes, createdAt: r.createdAt,
    }));
    statements.push(env.DB.prepare(
      `INSERT INTO headsets (id, asset_tag, brand, model, serial_number, status, assigned_to, department, notes, created_at, sort_order)
       SELECT json_extract(value,'$.id'), json_extract(value,'$.tag'), json_extract(value,'$.brand'), json_extract(value,'$.model'),
              json_extract(value,'$.serial'), json_extract(value,'$.status'), json_extract(value,'$.assignedTo'),
              json_extract(value,'$.department'), json_extract(value,'$.notes'), json_extract(value,'$.createdAt'), ? + key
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
  const result = await env.DB.prepare("DELETE FROM headsets WHERE id = ?").bind(id).run();
  return json({ ok: true, deleted: result.meta.changes });
}
