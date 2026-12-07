-- Rebuild headsets: asset tag no longer unique/required, add sort_order so the list keeps Excel order.
CREATE TABLE headsets_v2 (
  id TEXT PRIMARY KEY NOT NULL,
  asset_tag TEXT NOT NULL DEFAULT '',
  brand TEXT NOT NULL DEFAULT '',
  model TEXT NOT NULL DEFAULT '',
  serial_number TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'Available'
    CHECK (status IN ('Available', 'Issued', 'Defective')),
  assigned_to TEXT NOT NULL DEFAULT '',
  department TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  sort_order INTEGER NOT NULL DEFAULT 0
);

INSERT INTO headsets_v2 (id, asset_tag, brand, model, serial_number, status, assigned_to, department, notes, created_at, sort_order)
SELECT id, asset_tag, brand, model, serial_number, status, assigned_to, department, notes, created_at,
       ROW_NUMBER() OVER (ORDER BY created_at DESC)
FROM headsets;

DROP TABLE headsets;
ALTER TABLE headsets_v2 RENAME TO headsets;
CREATE INDEX idx_headsets_sort ON headsets(sort_order);

CREATE TABLE IF NOT EXISTS login_attempts (
  ip TEXT NOT NULL,
  ts INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_login_attempts ON login_attempts(ip, ts);
