CREATE TABLE IF NOT EXISTS sync_revision (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  version INTEGER NOT NULL
);
INSERT OR IGNORE INTO sync_revision (id, version) VALUES (1, 0);
CREATE TABLE IF NOT EXISTS sync_records (
  name TEXT PRIMARY KEY,
  payload TEXT NOT NULL,
  version INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sync_records_version ON sync_records (version, name);
