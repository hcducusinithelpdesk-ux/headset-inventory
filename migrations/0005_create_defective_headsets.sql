CREATE TABLE IF NOT EXISTS defective_headsets (
  id TEXT PRIMARY KEY NOT NULL,
  brand_model TEXT NOT NULL DEFAULT '',
  defective_asset_id TEXT NOT NULL DEFAULT '',
  condition TEXT NOT NULL DEFAULT '',
  last_known_user TEXT NOT NULL DEFAULT '',
  issue_damage TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'Pending',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_defective_headsets_sort ON defective_headsets(sort_order);
