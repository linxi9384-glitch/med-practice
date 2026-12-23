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

CREATE TABLE IF NOT EXISTS limited_revision (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  version INTEGER NOT NULL
);
INSERT OR IGNORE INTO limited_revision (id, version) VALUES (1, 0);
CREATE TABLE IF NOT EXISTS limited_records (
  name TEXT PRIMARY KEY,
  payload TEXT NOT NULL,
  version INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS limited_records_version ON limited_records (version, name);

CREATE TABLE IF NOT EXISTS extra_revision (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  version INTEGER NOT NULL
);
INSERT OR IGNORE INTO extra_revision (id, version) VALUES (1, 0);
CREATE TABLE IF NOT EXISTS extra_records (
  name TEXT PRIMARY KEY,
  payload TEXT NOT NULL,
  version INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS extra_records_version ON extra_records (version, name);
