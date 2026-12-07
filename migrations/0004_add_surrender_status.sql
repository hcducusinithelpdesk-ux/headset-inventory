-- Add 'Surrender' to allowed headsets.status values while keeping all existing records and sort_order.
CREATE TABLE headsets_v3 (
  id TEXT PRIMARY KEY NOT NULL,
  asset_tag TEXT NOT NULL DEFAULT '',
  brand TEXT NOT NULL DEFAULT '',
  model TEXT NOT NULL DEFAULT '',
  serial_number TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'Available'
    CHECK (status IN ('Available', 'Issued', 'Defective', 'Surrender')),
  assigned_to TEXT NOT NULL DEFAULT '',
  department TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  sort_order INTEGER NOT NULL DEFAULT 0
);

INSERT INTO headsets_v3 (id, asset_tag, brand, model, serial_number, status, assigned_to, department, notes, created_at, sort_order)
SELECT id, asset_tag, brand, model, serial_number, status, assigned_to, department, notes, created_at, sort_order
FROM headsets;

DROP TABLE headsets;
ALTER TABLE headsets_v3 RENAME TO headsets;
CREATE INDEX idx_headsets_sort ON headsets(sort_order);
